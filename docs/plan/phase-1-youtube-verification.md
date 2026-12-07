# Phase 1: YouTube verification

Subscribe-to-channel tasks on YouTube, behind `YOUTUBE_ENABLED` (off by default), with an API key only and no OAuth. This plan follows the shape of `phase-1-telegram-verification.md`. Facts were read from Google's own pages on 2026-12-06; each carries its mark.

## 1. Scope

- A performer links a YouTube channel by subscribing to one of our verification channels, the same follow-to-prove flow as TikTok and Instagram.
- An advertiser creates a campaign whose target is a channel, given as `@handle` or a channel URL, resolved to its channel id.
- A task is "subscribe to this channel". It is verified, and re-checked during the hold, with `subscriptions.list`.
- No like tasks, no comment tasks, no OAuth, no reading of anything but public subscriptions and channel metadata.

## 2. Risks and decisions

**Developer policy risk, stated plainly.** YouTube's API Services Developer Policies forbid what this feature does. Section III.F.3 ("Playback Integrity"), item c: "must not offer or provide incentives, rewards, or other compensation to users for engaging with" YouTube Applications, where engaging includes subscribing. CONFIRMED, https://developers.google.com/youtube/terms/developer-policies, read 2026-12-06. Paying performers to subscribe is that. Consequences to expect if Google notices: the API key or the whole Google Cloud project is suspended, every YouTube check then answers `source_error`, holds wait and then release under the outage rule, and new YouTube tasks stop. Subscriptions bought this way may also be removed by YouTube as spam, which would reverse holds through no fault of the performer. Section III.I.2 separately forbids automating or triggering actions "without the user's prior specific and express consent"; performers subscribe by hand, so that item is not the issue. CONFIRMED, same page.

**Decision D-YT1:** the code is built and stays off. Turning `YOUTUBE_ENABLED` on in production is a business decision for the client that accepts the policy risk above; it is listed in `phase-2-core-platform.md` section 17.

**Risk: hidden subscriptions might read as an empty list.** The plan treats `subscriptionForbidden` (403) as the answer for a channel whose subscriptions are private, but that is only PARTIALLY CONFIRMED (section 3). If YouTube instead answers 200 with an empty list, a performer who hides their subscriptions during a hold reads as `not_following` with the list read to its end, the same-source confirmation agrees, and the hold is reversed; after a release, a spot check would record a strike. That would break the rule that `private` never reverses or strikes. **Precondition before turning YouTube on:** one live call of `subscriptions.list` with `channelId` for a channel whose subscriptions are hidden must answer 403 `subscriptionForbidden`; if it answers 200, YouTube stays off until the source can tell the two apart.

**Decision D-YT2: subscribe tasks only.** A like cannot be verified with an API key: `videos.getRating` "Retrieves the ratings that the authorized user gave" and "Requires one of the following OAuth scopes" (CONFIRMED, https://developers.google.com/youtube/v3/docs/videos/getRating, read 2026-12-06), and no key-only way to read another user's like was found (UNCONFIRMED: only `videos.getRating` was checked). Comment tasks wait for the TikTok comment spike (group 4). So `youtube` campaigns accept `follow` targets only and the API refuses a like target with `campaign_invalid` (`youtube_follow_only`).

**Decision D-YT3: a daily unit budget.** Every call this feature makes is a list call of 1 unit; the default project quota is 10,000 units a day, reset at midnight Pacific Time. Our budget (`withBudget`) resets at midnight UTC, so every Pacific quota day overlaps two UTC budget days and up to twice `YOUTUBE_DAILY_UNITS` can be spent inside one quota day. The default is therefore 4,500 units, at most half the project quota, so the project quota is never reached by our own spend. Raising the cap above 5,000 makes `quotaExceeded` answers likely near the day boundary; they are `source_error`, so holds wait and nothing reverses, but checks stop until Pacific midnight.

**Decision D-YT4: public subscriptions are an eligibility rule.** A performer whose subscriptions are private cannot be verified at all, so linking checks that the channel's subscriptions are readable and refuses otherwise, with Arabic steps to make them public.

## 3. API facts

| Fact                                                                                                                                                                                        | Status              | Source                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------- |
| `subscriptions.list` takes exactly one filter: `channelId`, `id`, `mine`, `myRecentSubscribers` or `mySubscribers`                                                                          | CONFIRMED           | https://developers.google.com/youtube/v3/docs/subscriptions/list, 2026-12-06 |
| "Requests that use `channelId` to retrieve public subscriptions don't require OAuth 2.0 authorization."                                                                                     | CONFIRMED           | same                                                                         |
| `forChannelId`: "a comma-separated list of channel IDs. The API response includes only subscriptions matching those channels."                                                              | CONFIRMED           | same                                                                         |
| `maxResults` is 0 to 50, default 5                                                                                                                                                          | CONFIRMED           | same                                                                         |
| `subscriptions.list` costs 1 unit; `channels.list` costs 1 unit                                                                                                                             | CONFIRMED           | https://developers.google.com/youtube/v3/determine_quota_cost, 2026-12-06    |
| Default quota: "10,000 units per day combined for all other endpoints" (besides 100 `search.list` and 100 `videos.insert` calls)                                                            | CONFIRMED           | same                                                                         |
| "Daily quotas reset at midnight Pacific Time (PT)."                                                                                                                                         | CONFIRMED           | same                                                                         |
| `quotaExceeded` (403): "The request can't be completed because you have exceeded your quota."                                                                                               | CONFIRMED           | https://developers.google.com/youtube/v3/docs/errors, 2026-12-06             |
| `subscriptionForbidden` (403): "The requester isn't allowed to access the requested subscriptions."                                                                                         | CONFIRMED           | same                                                                         |
| That private subscriptions answer `subscriptionForbidden`                                                                                                                                   | PARTIALLY CONFIRMED | the error text fits; the page does not say "private"; no request made        |
| `accountClosed` and `accountSuspended` (403) and `subscriberNotFound` (404) on `subscriptions.list`                                                                                         | CONFIRMED           | same                                                                         |
| `channels.list` filters: `forHandle` ("can optionally begin with the `@` symbol"), `forUsername`, `id`, `managedByMe`, `mine`                                                               | CONFIRMED           | https://developers.google.com/youtube/v3/docs/channels/list, 2026-12-06      |
| Channel fields `snippet.customUrl`, `statistics.subscriberCount` (string, rounded to three significant figures), `statistics.hiddenSubscriberCount`, `statistics.videoCount` (string), `id` | CONFIRMED           | https://developers.google.com/youtube/v3/docs/channels, 2026-12-06           |
| Channel ids start with `UC` and are 24 characters                                                                                                                                           | UNCONFIRMED         | not stated on the reference pages; seen in channel URLs                      |
| The exact error body shape (`error.errors[].reason`)                                                                                                                                        | UNCONFIRMED         | no request made; the source reads `reason` from both known places            |
| A subscription's `snippet.resourceId.channelId` "identifies the subscribed channel"; `snippet.channelId` is the subscriber's                                                                | CONFIRMED           | https://developers.google.com/youtube/v3/docs/subscriptions, 2026-12-06      |
| III.F.3.c forbids incentives for subscribing                                                                                                                                                | CONFIRMED           | https://developers.google.com/youtube/terms/developer-policies, 2026-12-06   |

## 4. Domain and source contract

### 4.1 Value objects

- `Platform` gains `youtube`. An account id is the channel id, matched exactly and never by handle.
- A handle is `@name` or a `youtube.com/@name` link, stored lowercase, or a `youtube.com/channel/<id>` link, stored as the id with its case kept. A value that matches `UC` plus 22 of `A-Za-z0-9_-` is read as an id; a lowercased handle can never match because of the capital `UC`. The handle rule accepts 3 to 30 of `a-z0-9._-`: UNCONFIRMED, no Google page states YouTube's handle character set, and handles in other scripts (Arabic among them) may exist and would be refused as `characters`; a `youtube.com/channel/<id>` link always works as the fallback.

### 4.2 Answers

The source `youtube` (`adapters/youtube/`) answers two kinds.

- **profile**: `channels.list?part=id,snippet,statistics` by `forHandle` or `id`. No item is `not_found`. The evidence carries the channel id, the subscriber count (absent when hidden) and the video count. It then asks `subscriptions.list?part=id&channelId=<id>&maxResults=1`: an answer sets `followingVisible: true`, `subscriptionForbidden` sets it to `false`, and anything else leaves it unknown. Cost: 2 units.
- **follows**: `subscriptions.list?part=snippet&channelId=<performer>&forChannelId=<targets>&maxResults=50`, one call for up to 50 targets. A target whose channel id appears in `snippet.resourceId.channelId` is `verified`; one that does not appear is `not_following` with the list read to its end, because the filter is exact. `subscriptionForbidden` is `private`. `accountClosed`, `accountSuspended` and `subscriberNotFound` are `not_found`. `quotaExceeded`, any other 4xx or 5xx, a timeout and a body that does not parse are `source_error`, never a negative.

Follows on YouTube are read by membership (`follows: 'membership'` in the platform rules), so the re-check engine reads no performer profile first, as for Telegram. `youtube` is in `confirmSameSource`, so a negative reverses a hold only after a second call agrees.

## 5. Linking and eligibility

The existing claim flow: the performer enters `@handle` or a channel URL, the profile check resolves the channel id, eligibility runs, a verification channel from the pool (platform `youtube`) is assigned with a baseline `not_following`, the performer subscribes and presses verify. YouTube eligibility has one rule, `following_visible` (public subscriptions); a channel without videos or subscribers is a normal viewer and is not refused. The Arabic steps for making subscriptions public are on the eligibility screen.

## 6. Campaign targets

Each target is resolved with the profile check to its channel id; a missing channel is refused with `account_not_found`. Like targets are refused (D-YT2).

## 7. Configuration

| Key                   | Default | Meaning                                                    |
| --------------------- | ------- | ---------------------------------------------------------- |
| `YOUTUBE_ENABLED`     | `false` | Registers the YouTube platform, the source and the screens |
| `YOUTUBE_API_KEY`     | none    | Data API v3 key; `.env` and Railway only, never logged     |
| `YOUTUBE_DAILY_UNITS` | 4500    | Daily unit cap for the `youtube` source (D-YT3)            |

`features.youtube` is on only when the switch is set and the key is present.

## 8. Tests

Against a fake HTTP client: both profile filters, hidden subscriber counts, public and private subscriptions, a subscribed and an unsubscribed target in one call, every error reason above, `quotaExceeded` as `source_error`, and the key never appearing in an error. An API flow from linking through a release and a confirmed reversal, and a browser project `youtube`. The live test skips without `YOUTUBE_API_KEY`.

## 9. Status

Built, behind `YOUTUBE_ENABLED` (off; `features.youtube` also needs `YOUTUBE_API_KEY`):

- the platform (migration `0022` widens the platform checks), the handle rules of 4.1, and `follows: 'membership'`, so the re-check engine reads no performer profile;
- the `youtube` source of 4.2, assembled only with the key, in the profile and follows orders and in `confirmSameSource`, with the daily cap `YOUTUBE_DAILY_UNITS` (default 4,500 units);
- linking through the verification pool (platform `youtube`), with one eligibility rule, public subscriptions, and its Arabic steps on the eligibility screen;
- campaigns with subscribe targets only, given as `@handle` or a channel URL and resolved to the channel id; `youtube_follow_only` for a like target;
- screens: YouTube in the platform picker and campaign tabs when live, subscribe labels and instructions on task cards and pages, channel links (`/@handle` or `/channel/<id>`), and the claim page linking to the verification account on its own platform;
- tests: the source against recorded-shape replies (synthetic, written from the documented shapes, because no key exists), eligibility, an API flow from linking through a release and a confirmed reversal plus the private-subscriptions and like refusals, and the browser project `youtube` with axe, screenshots and the budget.

No request has been made to the YouTube Data API: there is no key. Still unverified: that private subscriptions answer `subscriptionForbidden`, the exact error body, channel id format, and real unit spend per check (planned: 2 units per profile, 1 per subscription check of up to 50 targets).
