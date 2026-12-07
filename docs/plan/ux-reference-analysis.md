# UX reference analysis

The signed-in screens of tfa3al.com, an Arabic engagement marketplace, compared with ours. The inputs are signed-in screenshots of the reference at 1920 px and its public pages (`/`, `/terms`, `/guide`), read on 2026-12-07 without signing in or automating anything there. The notes cover layout, information architecture, flows and interaction patterns only. Our name, mark, icons and every word of copy stay our own; no text or image from the reference is reproduced here or in the app. The palette follows the reference's style, a vivid blue on white and cool grey, chosen by the client; the mark and its colours are ours and do not resemble the reference's logo.

## 1. Screens

### 1.1 App shell

- **Regions, RTL order.** A fixed sidebar on the inline start (the right), about 300 px wide, then the content column. Inside the content column: an announcement banner across the full width, a header row, the page body, and a footer card at the end of the page.
- **Sidebar, top to bottom.**
  - The product mark and name.
  - A user card: avatar initial, display name and a "profile" sub-line, with a chevron to the profile.
  - A wallet card with two balances. The available balance is large and coloured; the campaign balance sits on a smaller second line. Two buttons share one row: a filled top-up and an outlined withdraw.
  - The nav, in collapsible groups with an icon tile per item:
    - home;
    - earn (tasks);
    - competitions;
    - advertisers, with a sub-tree per platform (follows, likes, comments) and "my campaigns";
    - linked accounts, with one entry per platform;
    - wallet and earnings;
    - invites and perks;
    - help and support.
  - The open item has a tinted background, a coloured icon tile and a bar on its inline-start edge. A group opens with a chevron.
  - Pinned to the bottom: an app-store badge and a dark-mode switch labelled with a moon icon.
- **Header row.** From the start:
  - a sidebar-collapse button;
  - a breadcrumb, current page first, then the workspace root;
  - a wide search field ("search a page or a service") with a leading magnifier;
  - a theme toggle;
  - a notification bell with a red count badge;
  - a user menu: avatar, name, an "account" sub-line and a chevron.
- **Banner.** A tinted strip with an icon, one sentence, one filled call to action and a close button at the far end. It is dismissible and reappears for a new announcement.
- **Footer.** A rounded card with three parts:
  - the mark and a one-line copyright;
  - two columns of bulleted links: terms, privacy, English versions, account deletion, user guide, support, partner programme, community groups;
  - a "report a problem" link in the destructive colour, and a trust pill ("safe and transparent") at the far end.
- **Mobile** (from the public pages): a bottom tab bar with five labelled items (home, wallet, earn, support, profile). The sidebar becomes a drawer behind the header button.

### 1.2 Signed-in home

- A large rounded hero card with a soft gradient. On the start side:
  - an eyebrow line with an icon;
  - a two-part headline;
  - a pill restating the promise;
  - a short paragraph with key phrases in bold;
  - two calls to action, a filled "earn from tasks" and an outlined "launch a campaign";
  - an app badge;
  - a row of three trust points, each with a small icon.
- On the end side, an illustration: the product mark in a glass tile, orbited by platform icons and two floating cards (a task reward and a wallet).
- The copy is short and second person, with one benefit per line.

### 1.3 Linked accounts, per platform

- **Page head.** The title names the platform, with a one-line lead and a primary "add account" button at the far end.
- **Platform tabs.** A full-width segmented pill control (TikTok, Instagram, X). The selected pill is filled with the primary colour; the others are plain text on the track.
- **Meta line.** The account count against the limit and the cooldown between additions, with the rule that new accounts are verified before they can take tasks. On the far side, a link to an optional "account safety mode".
- **Callout.** A card with an accent bar on its start edge, explaining that several accounts share one wallet, with an "add another account" button.
- **Acceptance rules.** A card headed by a shield icon, with a lead line under the heading. Each rule is a row:
  - a coloured line icon;
  - a bold rule with its number in it (public account, a real profile photo, minimum followers, minimum posts, minimum followed accounts, a following list open to everyone, no work for competing platforms);
  - one muted line of why the rule exists.
  - On Instagram the rules are a collapsed disclosure above the accounts.
- **Accounts card** (Instagram view).
  - The header shows "N · max 20" as a chip, and the safety-mode link.
  - Each account row shows:
    - the platform icon;
    - the handle in bold;
    - a status chip: "rejected" in red here; the other states were not seen;
    - the reason under it in red ("the account is private");
    - actions: a filled "start verification" and a text "hide from tasks" with an eye-off icon.
  - An inline add field closes the card: a dashed input with an `@username` placeholder and a filled "add" button.
- **States.** The rejected chip and reason are shown. Empty, loading and verified states are not in the screenshots.

### 1.4 Campaign creation

- **Head.** A short motivational title and a one-line lead naming the platforms.
- **Step 1, choose the service.** A wrap grid of outlined chips, one per platform-kind pair (follows, likes and comments for TikTok; subscribers and comments for YouTube; follows and likes for Instagram; follows, likes, reposts and replies for X). Each chip has the platform glyph; the selected one is filled. The same choice is mirrored by the sidebar's advertiser sub-tree.
- **Step 2, choose the tier.** Radio cards, one per tier:
  - the service name;
  - a tier chip ("no guarantee", or "30-day guarantee" in green with a shield);
  - the price per 1,000;
  - a total on the far side, with the guarantee surcharge as a second line.
  - The selected card has a primary ring.
- The form continues below the fold; it was not captured.

### 1.5 Campaigns list

- The head has a two-part title, a one-line lead and a primary "new campaign" button at the far end.
- **Empty state.** A centred card with:
  - a muted icon tile (megaphone);
  - a bold one-line title;
  - one muted line of what to do;
  - one filled call to action.
- The footer card follows.

### 1.6 Public pages

- **`/`.** The same shell, then these sections:
  - a hero with two calls to action and an app badge;
  - an illustrative demo, labelled as illustrative;
  - task cards per platform with a time estimate;
  - three steps;
  - explainers for the task states;
  - advertiser tier cards;
  - filter tabs;
  - a features grid;
  - an FAQ accordion with category chips and a search box;
  - a closing call to action.
- **`/terms`.** A title, a last-updated line, a numbered table of contents with anchors (27 sections), then numbered clauses. One highlighted notice warns against undoing an action after payment.
- **`/guide`.** A title, an "ask support" button, and tabs for users and admins. Then topics with anchors, each with an intro, numbered steps and a caution note.

### 1.7 Copy tone

- Body copy is colloquial Egyptian Arabic in the second person. Our copy follows the same register: every string in `messages/ar.json` is written fresh in Egyptian Arabic, with security, money and legal meaning kept exact. Headings are short and benefit-led. Rules carry a one-line reason.
- Legal text is formal and numbered.
- There are no emoji outside the illustrative demo. Numbers are Western digits, and money is in US dollars with up to five decimals in the wallet.

## 2. Mapping

| Reference                    | Ours now                                                                  | Gap                                                             | Decision                                                                                                                                                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sidebar with groups          | A 112 px icon rail with six flat links; a bottom bar on phones            | No user card, wallet card or groups; no theme switch in the nav | **Adopt.** A sidebar on the inline start with the mark, a user card, a wallet card, and collapsible groups (earn, advertise, accounts, wallet, admin) built on `<details>` with no script. The theme switch sits at the bottom.                                        |
| Wallet card, two balances    | Three balances on `/wallet` only                                          | Not visible from other pages                                    | **Adapt.** The card shows our three balances, available large, pending and committed small. Top-up and withdraw link to `/wallet`. The two-balance model is a client decision (section 3).                                                                             |
| Header tools                 | The wordmark, bell, settings, theme and sign-out                          | No breadcrumb, search or user menu; no page title on phones     | **Adopt.** A breadcrumb and the page title come from the route segment. Page search is a client-side command list over our own routes, loaded on first open. The bell keeps its count. A user menu (settings, security, sign-out) uses the native `popover` attribute. |
| Announcement banner          | None                                                                      | Missing                                                         | **Adopt behind `ANNOUNCEMENT_BANNER_ENABLED`.** One announcement row edited by an admin; dismissal stored per user on the server, so a new announcement shows again.                                                                                                   |
| Footer                       | None in the app                                                           | Missing                                                         | **Adapt.** The mark, a copyright line and links to our existing help destinations. Terms, privacy and account-deletion pages need client-supplied legal text, so they are out of scope (section 3).                                                                    |
| Signed-in home               | Sign-in lands on `/accounts`; `/` is the public landing                   | No home inside the shell                                        | **Adopt.** `/home` inside the shell: a hero with our own headline, two calls to action (earn from tasks, launch a campaign) and three trust points. Sign-in lands there. Without the exchange it offers linking an account instead.                                    |
| Platform pill tabs           | Bordered tab chips on `/campaigns/new`; `/accounts` stacks every platform | No segmented control; long page                                 | **Adopt.** A segmented pill control for the live platforms on `/accounts` and `/campaigns/new`.                                                                                                                                                                        |
| Count, limit and status chip | A slot meter; linked rows with a badge; open claims as links              | No chip with a reason, no failed claims                         | **Adopt.** A count against the limit, and a status chip per row (verified, awaiting follow, failed with its reason in words).                                                                                                                                          |
| Account actions              | Remove; open claim link                                                   | No hide-from-tasks                                              | **Adopt behind `ACCOUNT_HIDE_ENABLED`.** A hidden account gets no new tasks but keeps its open holds and still counts towards the limit. "Start verification" is our continue-claim link.                                                                              |
| Inline add field             | Link to `/accounts/link?platform=`                                        | Extra page before typing                                        | **Adapt.** An inline field that starts the same claim flow with the handle filled in.                                                                                                                                                                                  |
| Rules with a why             | Rules appear only after a failed check                                    | Rules not shown up front                                        | **Adopt.** The rules list comes from the API, which reads the same rule list and thresholds the eligibility check uses, so the text always matches. Telegram shows its bot steps instead.                                                                              |
| Account safety mode          | None                                                                      | Missing                                                         | **Out of scope.** Its behaviour is not visible from the outside. It touches verification rules (section 3).                                                                                                                                                            |
| Service chip grid            | Platform tabs, then a per-target kind select                              | No overview of every service                                    | **Adopt.** A chip grid of every live platform and kind, from one map that matches the API's follow-only platforms. The chosen kind preselects the target form.                                                                                                         |
| Tier cards per 1,000         | A summary with the fee                                                    | No per-1,000 price                                              | **Adapt.** One card, "standard", showing the price per 1,000 from the configured minimum reward and fee, computed with the same function as the summary. Guarantee tiers are not built (section 3).                                                                    |
| Campaigns list, empty state  | List with state chip and progress; empty state with a create button       | No page-level action; empty states vary                         | **Adopt.** A page head with a lead and the action at the far end. Every empty state gets an icon, a title, one line and one call to action.                                                                                                                            |
| Sign-in, sign-up             | A narrow column with the wordmark                                         | Different visual language from the shell                        | **Adapt.** A two-pane card: the form, and a brand panel with three trust points (hidden on phones).                                                                                                                                                                    |
| Mobile                       | A bottom bar with icon and label; the header shows the wordmark           | No drawer; the page title is not in the header                  | **Adopt.** The sidebar becomes a drawer opened from the header, the bottom bar marks the active page with a filled pill and its label, and the header shows the current page title.                                                                                    |
| FAQ, guide, terms            | Landing sections behind `LANDING_SECTIONS_ENABLED`                        | No guide or terms pages                                         | **Out of scope.** Needs client-written legal text and support channels.                                                                                                                                                                                                |
| App-store badge              | None                                                                      | No native app                                                   | **Out of scope.** There is no app.                                                                                                                                                                                                                                     |

## 3. Features the reference has and we do not

| Feature                                | What it would take                                                                                                                                                                                                                                                                                                                   | Touches money or verification |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| Two balances (earned and campaign)     | Splitting the user wallet into a withdrawable earnings account and a spend-only campaign account. That means new ledger account kinds, transfer rules between them, and a migration of existing balances. Today one available balance both funds campaigns and pays out. **Client decision.**                                        | Money                         |
| Per-1,000 pricing with guarantee tiers | Per-1,000 display is built here from the existing price. Guarantee tiers would sell a refill or compensation promise for N days. That needs a tier on each campaign, a compensation budget, a drop threshold per service, a compensation action once every 72 hours, and ledger entries for it. **Pricing decision for the client.** | Money and verification        |
| Hide from tasks                        | Built here behind `ACCOUNT_HIDE_ENABLED`.                                                                                                                                                                                                                                                                                            | Neither                       |
| Account safety mode                    | Undefined from the outside. Probably fewer or slower tasks per account. Needs a product definition first.                                                                                                                                                                                                                            | Verification                  |
| 20 accounts and a cooldown             | We allow `maxAccountsPerPlatform` (5 by default) and have no wait between additions. Raising the limit is configuration. A cooldown between additions needs a rule in the claim start and an error code. **Client decision.**                                                                                                        | Verification                  |
| Stricter account rules                 | A real profile photo, a minimum of followed accounts, and no work for competing platforms. The first two are rules over facts we already read (avatar signal, following count). The last is a terms clause, not a check. **Client decision.**                                                                                        | Verification                  |
| Page search                            | Built here, client-side over our own routes, at no server cost.                                                                                                                                                                                                                                                                      | Neither                       |
| Competitions                           | A contest model (period, metric, prizes), a leaderboard, and prize payouts through the ledger.                                                                                                                                                                                                                                       | Money                         |
| Referrals                              | A referral code at sign-up, attribution, and a reward rule paid on the referee's first released task, with abuse limits.                                                                                                                                                                                                             | Money                         |
| X (Twitter)                            | A verification source for X follows, likes, reposts and replies. No source is evaluated yet. Same shape as the Instagram and YouTube work.                                                                                                                                                                                           | Verification                  |
| Resellers, merchants, peer exchange    | Deposits through approved resellers, and selling balance between members with admin arbitration.                                                                                                                                                                                                                                     | Money                         |

## 4. Client decisions raised

1. **Balances.** Whether to split into earned and campaign balances, or keep one available balance.
2. **Guarantee tiers and pricing.** Whether to sell guarantee tiers, and if so the drop threshold per service, the guarantee length and the surcharge. Per-1,000 display is built now.
3. **Account limit and cooldown.** Keep 5 per platform with no cooldown, or move to 20 with a wait between additions.
4. **Stricter account rules.** A real profile photo, a minimum of followed accounts, and a no-competing-platforms clause.
5. **Legal pages.** Terms, privacy and account deletion text, and the support channels the footer should link to.
