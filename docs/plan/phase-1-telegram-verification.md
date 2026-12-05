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

1. The user picks Telegram on `/accounts/link`. The API creates a claim with a one-time code, expiring like other claims (`CLAIM_TTL`), and shows `t.me/<bot>?start=<code>`.
2. The user presses Start. The poller reads `/start <code>`, finds the open claim by code, and records `from.id` (numeric) and `from.username` (display only).
3. The claim is verified when the numeric id is recorded. If the numeric id is already linked to another person, the claim fails with `account_owned_elsewhere`, matching by id only.
4. The bot replies once, in Arabic, that the account is linked. That is a private chat reply, within the one-per-second rule.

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

The research above is done.

Built so far: the platform plumbing, the `getChatMember` source with tests against a fake Bot API, the bot-administrator check on campaign targets, and a live test that skips without the token. Not built yet: deep-link linking, the poller and its offset table, the link screen, and the browser project.

`TELEGRAM_CONFIRM_DELAY_SECONDS` is wired: the verifier takes `confirmDelayByPlatform`, the API gives Telegram its own delay (`confirmDelaysOf`), and TikTok and Instagram keep `VERIFICATION_CONFIRM_DELAY_SECONDS`.

Linking design for the next session, chosen so the claim model does not change (a claim needs an account id and a platform account at creation, and Telegram learns the id only at `/start`):

1. Starting a Telegram link writes a row in a new `telegram_link_codes` table (code, user id, expires at the claim TTL, used at), and the screen shows `t.me/<TELEGRAM_BOT_USERNAME>?start=<code>`.
2. The poller reads `/start <code>`; for an unused, unexpired code it finds or creates the `platform_accounts` row for `from.id` (handle from `from.username`, or the id when there is none), refuses an id linked to another person (`account_owned_elsewhere`), then creates the claim and verifies it in the same transaction, marks the code used, and replies once in Arabic.
3. The poller is a pg-boss singleton started only when `features.telegram` is on; its offset lives in a one-row `telegram_poll_offsets` table. Nothing in this plan is built yet; see the build status in `phase-2-core-platform.md` section 15.1.
