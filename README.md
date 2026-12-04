# Meridian

Meridian helps learners find their bearings with practical guidance from someone who has been there. The frontend is a static HTML, CSS, and JavaScript app for GitHub Pages; Supabase provides authentication, database, and private storage.

## Run and deploy

Open the project with a local static web server while developing. Google sign-in does not work from `file://` URLs. Publish the repository through its existing GitHub Pages workflow; no framework or build step is required. The Supabase CLI package files are kept in `tools/supabase-cli/`. From the repository root, install them with `npm ci --prefix tools/supabase-cli`; in PowerShell, run the CLI with `.\tools\supabase-cli\node_modules\.bin\supabase.cmd`.

`supabase-config.js` contains only the public Supabase URL and publishable key. Never place service-role, payment, mail-provider, or video-provider secrets in browser files.

## Supabase setup

The deployed Meridian database already has the app’s profiles, bookings, social feed, reports, verification, and private storage tables. For a new or updating project, run **`supabase/manual-sql/supabase_meridian_safety_moderation.sql` once** in **Supabase → SQL Editor**. It now includes the learner-goals tables so there is one Meridian product migration to run.

That migration adds private age and guardian-consent fields, contact-detail filtering, reporting review tools, block records, fixed 30-minute booking safeguards, a 12-hour response window, a database-level one-person-per-time lock, private booking notifications and call reminders, mentor journey/results, fixed-weight matching, mentor achievement review with private proof and redacted public files, and the settlement ledger. The starting commission is 25%; change it in `meridian_platform_config.commission_percent` before new bookings if needed. Booking slots are 8:00 AM–12:00 AM India time; the last 30-minute call starts at 11:30 PM. Seniors can block unavailable times; slots and duration remain company-set.

Booking requests, decisions, cancellations, and 10-minute call reminders appear in the signed-in notification center. The migration schedules reminders through `pg_cron` when available. If it reports that `pg_cron` is unavailable, schedule `public.meridian_notify_upcoming_calls()` to run every five minutes in Supabase Scheduled Functions.

These SQL files use `auth.uid()` to tie rows to signed-in profiles; they do not need an email address written into SQL. The Meridian migration is designed to be rerun after updates; back up the project before applying database changes and use the latest complete file.

### Meridian team admin access

The **Meridian Admin** page is for team accounts explicitly listed in `public.verification_admins`. The app and database both check this allow-list; ordinary users cannot grant themselves admin access. Add only trusted team accounts, after they have signed in once, by replacing the example email and running this in the Supabase SQL Editor:

```sql
insert into public.verification_admins (user_id)
select u.id
from auth.users u
where lower(u.email) = lower('TEAM_MEMBER_EMAIL')
  and not exists (
    select 1 from public.verification_admins a where a.user_id = u.id
  );
```

Admin access enables the app's review queues and moderation/settlement tools. It does not bypass database protections or put a service-role key in the website. Keep private learner chats and unrelated private data outside blanket admin access; use only the specific review tools needed for safety and account operations.

## Current product rules

- The public brand is **Meridian**. Existing Supabase table and RPC names remain internal compatibility interfaces; Meridian-prefixed browser settings automatically migrate previous saved preferences.
- People choose Learner, Senior, or Both. A Senior is still a learner.
- Learners book a verified Senior directly and explain what they want guidance on. A booking holds its time while pending or confirmed.
- A scheduled 30-minute Bearings call opens private in-site chat at the booked time. Only the two participants can read or send messages during that window.
- Do not share personal contact details or home addresses. The app checks content in the browser and the database applies a second filter.
- Achievement evidence and school verification files remain private. Only reviewer-approved, redacted achievement summaries and optional reviewed copies appear on public Senior profiles.
- The Meridian live call is a private two-person 100ms room, opens five minutes before its scheduled 30-minute slot, and is configured without recording. Participants start with camera and microphone off.
- Payments are authorized during checkout and captured only when the Senior accepts. A cancellation after capture requests a refund; completed calls are recorded in the configured commission and Senior share ledger. Payouts are manual and shown in the Senior dashboard and reviewer ledger.
- The current release metadata is in `config/version.json`; release automation uses Conventional Commits and release-please. Do not hand-edit the version during ordinary feature work.

## External launch requirements

GitHub Pages serves only the static frontend. Never put payment, email, or video secrets in browser files. Deploy the Supabase Edge Functions before enabling live sessions:

```text
supabase functions deploy meridian-create-order
supabase functions deploy meridian-verify-payment
supabase functions deploy meridian-session-action
supabase functions deploy meridian-create-room
supabase functions deploy meridian-video-token
supabase functions deploy meridian-delete-account
supabase functions deploy meridian-guardian-consent --no-verify-jwt
supabase functions deploy meridian-razorpay-webhook --no-verify-jwt
```

In **Supabase → Edge Functions → Secrets**, set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `MERIDIAN_100MS_ACCESS_KEY`, `MERIDIAN_100MS_APP_SECRET`, `MERIDIAN_100MS_TEMPLATE_ID`, and `MERIDIAN_100MS_ROLE` (the role must exist in that 100ms template). `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are supplied by Supabase to deployed functions; never copy the service-role key into the site. In Razorpay, use an approved account with manual capture. Register the deployed `meridian-razorpay-webhook` URL for `payment.authorized`, `payment.captured`, and `refund.processed`. Test checkout, capture, decline, cancellation, refund, and settlement with test-mode keys first. The Senior and reviewer dashboards show the split and payment state; no automatic mentor transfer is initiated. External payout activation remains a separate step requiring explicit approval and payment-provider setup.

Guardian consent is confirmed directly by the parent or guardian through a one-time email link sent via the approved Brevo transactional email API. The sender display name is **Meridian**. The free Brevo plan adds Brevo branding to emails. Before enabling this flow, verify the Meridian sender address/domain in Brevo and set these Supabase Edge Function secrets: `BREVO_API_KEY`, `MERIDIAN_BREVO_SENDER_EMAIL` (the verified sender address), and `MERIDIAN_SITE_URL` (for GitHub Pages, `https://connect-peer.github.io/Meridian/`). Supabase supplies its own URL and keys to Edge Functions. In Brevo, enable anonymous tracking for transactional emails so guardian clicks are not tied to an identifiable contact. Then deploy `meridian-guardian-consent` with `--no-verify-jwt`: the function verifies signed-in child requests itself, while guardian decisions require a cryptographically random, expiring, single-use token. Do not expose the Brevo API key in the browser. The link opens `guardian-consent.html`; merely opening it does not act on consent. The guardian must press an explicit Confirm or Cancel button.

To install guardian email consent, ensure `supabase/manual-sql/supabase_meridian_safety_moderation.sql` and `supabase/manual-sql/meridian_guardian_account_policy.sql` have already been run, then run `supabase/migrations/20261202100613_meridian_guardian_email_consent.sql`. This adds the private one-time-token audit table and server-only consent functions. Changing guardian details invalidates old links. Guardian consent applies to learners and mentors; school-document review and the separate mentor clearance remain safety-reviewer decisions. The existing guardian-account matching restriction is preserved.

If the guardian-consent migration was already run before the used-link page update, also run `supabase/migrations/20261202111500_guardian_consent_link_status.sql`. Then redeploy `meridian-guardian-consent` and publish the updated `guardian-consent.html`. The page checks the link without consuming it, hides the decision buttons after use, and tells the guardian when they can close the tab.

Guardian email matching is enforced by `supabase/manual-sql/meridian_guardian_account_policy.sql`, which should be run after `supabase/manual-sql/supabase_meridian_safety_moderation.sql`. A guardian email linked to a normal Meridian learner or mentor cannot be approved for consent or used to unlock a new booking. Authorized staff can be allowlisted in the private `meridian_staff_accounts` table; existing `verification_admins` accounts are automatically treated as admins/reviewers for this check, regardless of their learner/mentor profile role. Changing guardian details clears the old consent approval and requires a fresh email confirmation.

Permanent account deletion uses `supabase/manual-sql/meridian_account_deletion.sql` plus the authenticated `meridian-delete-account` Edge Function. Run the SQL in Supabase SQL Editor and deploy the function before showing the delete button. It removes account-owned Meridian records and files before hard-deleting the Supabase Auth user. It refuses deletion while calls or payments/refunds/payouts are unresolved. External payment-provider records follow that provider's retention rules.

## Main files

- `index.html`: Meridian pages, styles, navigation, and dialogs.
- `app.js`: frontend behavior and Supabase calls.
- `supabase-config.js`: browser-safe Supabase configuration only.
- `config/` and `.github/release-please/`: application and release configuration.
- `supabase/manual-sql/`: one-time Supabase SQL setup and maintenance scripts.
- `supabase/migrations/`: ordered database migrations for later product changes.
- `supabase/manual-sql/meridian_account_deletion.sql`: secure, self-only database cleanup used before permanent Auth deletion.
- `supabase/functions/`: server-only payment, video, and account-deletion handlers. These run on Supabase, never GitHub Pages.
- `guardian-consent.html`: parent/guardian confirmation page opened by the one-time email links.
