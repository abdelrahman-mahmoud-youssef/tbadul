# Phase 1: Telegram verification

Join-channel tasks on Telegram, behind `TELEGRAM_ENABLED` (off by default). This plan follows the shape of `phase-1-tiktok-verification.md`. Facts were read from Telegram's own pages on 2026-12-03 and are marked `[docs]`; anything not stated there is marked UNCONFIRMED.

## 1. Scope

- A performer links a Telegram account by pressing Start in our bot from a one-time deep link; the bot records the numeric Telegram user id against the claim.
- An advertiser creates a campaign whose target is a public channel (`@username` or a `t.me` link) and adds our bot to that channel as an administrator.
- A task is "join this channel". It is verified, and re-checked during the hold, with `getChatMember`.
- No reading of messages, no posting into channels, no member lists.

## 2. Compliance note

The Bot API is Telegram's official interface for bots, so no scraping is involved. The bot only answers `/start` in private chats and calls `getMe`, `getChat`, `getChatAdministrators` and `getChatMember`. It never sends messages to channels. A user is identified by the numeric id Telegram gives the bot, never by username, because usernames are optional and can change.

## 3. Domain and source contract

### 3.1 Value objects

- `Platform` gains `telegram`. A Telegram account id is the numeric `User.id`: "may have more than 32 significant bits", "at most 52 significant bits, so a 64-bit integer or double-precision float type is safe" `[docs]` (https://core.telegram.org/bots/api#user). It is stored as text in the existing account id column, so nothing narrows it.
- A channel target is `@username`. A `t.me/<username>` link is normalised to it. Private invite links (`t.me/+...`) are refused, because `getChatMember` takes "username of the target supergroup or channel in the format `@username`" `[docs]` (https://core.telegram.org/bots/api#getchatmember).

### 3.2 Checks

One check kind is added: `member`, which asks whether user U is in channel C now.

### 3.3 Outcomes

`getChatMember` returns a `ChatMember` whose `status` is one of `creator`, `administrator`, `member`, `restricted`, `left` or `kicked` `[docs]` (https://core.telegram.org/bots/api#chatmember). The banned status is spelled `kicked`.

| Answer                                                                                                                  | Outcome                                                        |
| ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `creator`, `administrator`, `member`                                                                                    | `verified`                                                     |
| `restricted` with `is_member: true` ("True, if the user is a member of the chat at the moment of the request" `[docs]`) | `verified`                                                     |
| `restricted` with `is_member: false`, `left`, `kicked`                                                                  | `not_following` (a negative)                                   |
| HTTP 429, any network error, a timeout, `ok: false` for any other reason                                                | `source_error`, never a negative                               |
| The bot is not an administrator of the channel any more                                                                 | `source_error`, and the campaign is flagged for the advertiser |

A negative reverses a hold only after a second `getChatMember` call, made after a short delay, gives the same negative. This mirrors the rule that a reversal needs a negative confirmed by a second read. The delay is configured by `TELEGRAM_CONFIRM_DELAY_SECONDS` (default 30).

### 3.4 Contract

The Telegram source implements the same `VerificationSource` port as the TikTok sources, for the `member` kind only. It is the only source for Telegram, so the chain is that one source.

## 4. Bot API facts

- **Admin requirement.** "The method is only guaranteed to work for other users if the bot is an administrator in the chat." `[docs]` (https://core.telegram.org/bots/api#getchatmember). So a target is accepted only once our bot is an administrator of the channel.
- **Checking the bot's own admin status.** `getChatAdministrators` returns an array of `ChatMember`; "By default, bots other than the current bot are omitted" `[docs]` (https://core.telegram.org/bots/api#getchatadministrators). The current bot therefore appears when it is an admin, and we look for an entry whose user id equals our own id from `getMe`. `getMe` now returns `BotFullInfo` (changed 2026-11-22) `[docs]` (https://core.telegram.org/bots/api).
- **Errors.** An unsuccessful reply has `ok: false`, a `description`, an `error_code` ("subject to change"), and optional `parameters.retry_after`, which is "the number of seconds left to wait before the request can be repeated" `[docs]` (https://core.telegram.org/bots/api#making-requests, #responseparameters). The exact 429 body is not shown: UNCONFIRMED. We treat any `retry_after` or HTTP 429 as `source_error` and back off for that many seconds.
- **Rate limits.** The FAQ gives message limits only: one message per second per chat, 20 per minute in a group, about 30 per second broadcast `[docs]` (https://core.telegram.org/bots/faq). No limit is stated for `getChatMember`: UNCONFIRMED. The re-check engine already batches per performer and spreads work; Telegram calls carry their own budget key, so a 429 slows only Telegram.
- **Deep links.** `https://t.me/<bot_username>?start=<parameter>`; allowed characters are "A-Z, a-z, 0-9, _ and -"; "The parameter can be up to 64 characters long"; the bot receives the text `/start <parameter>` `[docs]` (https://core.telegram.org/bots/features#deep-linking). Our parameter is a random base64url code of 32 characters.

## 5. Receiving updates: long polling

The two ways are "mutually exclusive" `[docs]` (https://core.telegram.org/bots/api#getting-updates). A webhook needs HTTPS on port 443, 80, 88 or 8443 with no redirects, and can carry a secret in `X-Telegram-Bot-Api-Secret-Token` `[docs]` (https://core.telegram.org/bots/api#setwebhook). Undelivered updates are kept for at most 24 hours `[docs]`.

**Choice: long polling (`getUpdates` with `timeout` 25 s), run as a pg-boss singleton job in the API process.**

- It needs no public route, so there is no new attack surface. Railway's public URL is HTTPS on 443, so a webhook would also work, but every redeploy would race the webhook against the old instance.
- It runs once across replicas because the job is a singleton. The `offset` it confirms ("an update is considered confirmed as soon as getUpdates is called with an offset higher than its update_id" `[docs]`) is stored in the database, so a restart resumes where the last run stopped.
- It only needs `/start <code>` messages, which are rare. Long polling costs one open request.
- If the queue were down for a day, updates older than 24 hours would be lost. A lost `/start` only means the user presses Start again.

## 6. Linking

1. The user picks Telegram on `/accounts/link` and asks for a link. The API writes a row in `telegram_link_codes` (a random base64url code of 32 characters, the user, `expires_at` at the claim time to live) and shows `t.me/<TELEGRAM_BOT_USERNAME>?start=<code>`. Asking again returns the open code instead of a new one.
2. The user presses Start. The poller reads `/start <code>` from a private chat. In one transaction it moves the stored offset past the update, locks the code row, refuses a used or expired code, finds or creates the `platform_accounts` row for the numeric `from.id` (both `external_id` and `numeric_id`; the handle is `from.username`, or the id when there is none), refuses an id actively linked to another person (`account_owned_elsewhere`, by id only), enforces the per-platform account limit, inserts the claim already `verified` with the link, and marks the code used.
3. After the commit the bot replies once, in Arabic. A bare `/start` gets the instructions; any other message, group chat or bot sender is skipped without a reply. The replies live in `apps/api/src/telegram/messages/ar.json`, because the web app owns `apps/web/messages/ar.json` and the API cannot read it.

## 7. Campaign targets

On create and on edit, each Telegram target is resolved with `getChat(@username)` and checked with `getChatAdministrators`. If our bot is missing, the request is refused with `telegram_bot_not_admin` and Arabic steps: open the channel, then Administrators, then Add administrator, search for the bot by its username, and allow no extra rights. The source must still answer `source_error` for a channel the bot has left since.

## 8. Configuration

| Key                              | Default | Meaning                                                           |
| -------------------------------- | ------- | ----------------------------------------------------------------- |
| `TELEGRAM_ENABLED`               | `false` | Registers the Telegram platform, linking, targets and the poller. |
| `TELEGRAM_BOT_TOKEN`             | none    | The bot's token. A secret, `.env` and Railway only, never logged. |
| `TELEGRAM_BOT_USERNAME`          | none    | Used to build deep links and to explain admin steps.              |
| `TELEGRAM_CONFIRM_DELAY_SECONDS` | 30      | Delay before the confirming second read of a negative.            |

## 9. Tests

Run against a fake Bot API, covering:

- every status mapping;
- 429 with `retry_after`, and network errors, as `source_error`;
- `restricted` with and without `is_member`;
- a confirmed negative versus a flapping one;
- a deep-link claim that matches by id and refuses an id owned by someone else;
- a bot-not-admin refusal;
- poller offset persistence.

Live tests are skipped unless the name `TELEGRAM_BOT_TOKEN` is present; the value is never read by tooling.

## 10. Facts register

| Fact                                             | Status             | Source                                                      |
| ------------------------------------------------ | ------------------ | ----------------------------------------------------------- |
| `getChatMember` statuses and `is_member` meaning | confirmed `[docs]` | https://core.telegram.org/bots/api#chatmember               |
| Admin needed for reliable `getChatMember`        | confirmed `[docs]` | https://core.telegram.org/bots/api#getchatmember            |
| `@username` accepted for channels                | confirmed `[docs]` | https://core.telegram.org/bots/api#getchatmember            |
| `retry_after` on flood control                   | confirmed `[docs]` | https://core.telegram.org/bots/api#responseparameters       |
| Exact 429 body                                   | UNCONFIRMED        | not shown in the docs                                       |
| Rate limit for `getChatMember`                   | UNCONFIRMED        | FAQ covers messages only                                    |
| Deep-link parameter: 64 chars, `A-Za-z0-9_-`     | confirmed `[docs]` | https://core.telegram.org/bots/features#deep-linking        |
| Webhook and polling exclusive; 24 h retention    | confirmed `[docs]` | https://core.telegram.org/bots/api#getting-updates          |
| `User.id` at most 52 bits; `username` optional   | confirmed `[docs]` | https://core.telegram.org/bots/api#user                     |
| `getMe` returns `BotFullInfo`                    | confirmed `[docs]` | https://core.telegram.org/bots/api (2026-11-22 change note) |

## 11. Status

Built, behind `TELEGRAM_ENABLED` (`features.telegram` also needs `TELEGRAM_BOT_TOKEN` and `TELEGRAM_BOT_USERNAME`):

- the platform plumbing (migration `0020`), the `getChatMember` source, the bot-administrator check on campaign targets and same-source confirmation with `TELEGRAM_CONFIRM_DELAY_SECONDS`;
- linking by deep link as in section 6 (migration `0021`: `telegram_link_codes` and the one-row `telegram_poll_offsets`; `POST` and `GET /api/telegram/link`);
- the poller: the pg-boss job `telegram-poll`, scheduled every minute with the `stately` policy, so one run is active across replicas; each run long-polls `getUpdates` (`timeout` 25, request timeout 25 s plus `OUTBOUND_TIMEOUT_MS`) for about 50 s and waits 5 s after a failed read. The queue starts when the exchange or Telegram is on;
- the re-check engine no longer reads a performer profile for platforms whose follows are read by membership (`followsReadList` in the platform rules). Before this, a Telegram hold would have been reversed as `account_gone`, because `getChat` cannot read a user;
- the target check reads the bot's admin status live (`maxAgeMs: 0`), because the profile cache does not keep `managedByUs`;
- screens: the Telegram branch of `/accounts/link` (a server action, no client script of its own) and join labels on the feed card and the task page;
- tests: the Bot API adapter against a fake HTTP client (offset and timeout parameters, 409 and 429 as errors, the token absent from errors), linking on PostgreSQL (one code per user, numeric id, the username fallback, used, expired and unknown codes, an id owned elsewhere, the account limit, the offset never moving back), an API flow from linking through a release and a confirmed reversal, and the browser project `telegram` in `playwright.platforms.config.ts` with axe, screenshots and the 150 KB budget.

No request has been made to the Bot API: there is no token. The live test skips without `TELEGRAM_BOT_TOKEN`.

Operations: `getUpdates` answers 409 while a webhook is set or another process polls with the same token, so the production token must never be used by a local or staging process. Unverified until a token exists: the exact 429 body, a rate limit for `getChatMember`, and the reply text rendering in the Telegram clients.
