# Kamama cards: data preservation and release rules

Yaniv's latest instruction (30.12.2026) replaces the former backup-before-every-
deployment rule. Classify the change by its actual write paths and side effects.

- Pure CSS, text, layout, localization and documentation changes do NOT require
  a full production data export or backup comparison, provided stored values,
  form payloads, writes, tokens, links, balances and notifications cannot change.
- Require a current verified durable backup before changes that can affect
  persisted data or schema, IDs, tokens, links, balances, transactions,
  notification queues or reminder/sync behavior. A frontend change that alters
  writes or submitted values counts as data-affecting.
- For data-affecting changes and independent scheduled backups, follow the
  procedure below. If ALL business data and recoverable schema match an existing
  verified durable backup, reuse it. Create a new backup only on content changes
  or when no verified backup exists.
- Independent scheduled backup checks run on the 1st and 15th of each month
  (Asia/Jerusalem), covering cards/gifts, booking data and future clinic events.
  Scheduling is not proof of a successful backup: require capture validation and
  durable-save receipts and report failures.
- GitHub retains code history. Record pre-change and released commit SHAs for
  reviewed code rollback; code history is not a data backup.
- Read-only inspection and local edits/tests do not require a production backup.
- When a data backup is required, export a consistent snapshot of all five
  business tables using public.export_card_backup() under the actual owner's
  authenticated identity, or the equivalent read-only snapshot query.
- Compare ALL rows and columns and recoverable schema with the saved snapshot;
  row counts or timestamps alone do not establish that data is unchanged. Ignore
  only export capture timestamps when comparing. Validate unique IDs and links.
- When data/schema differ, save the new snapshot outside the live database in the user's private saved files
  or another explicitly authorized durable backup destination. Do not rely on
  scratch files, GitHub source history, or a provider plan as a data backup.
- For reuse, verify the saved file checksum and original save receipt; record the
  current comparison without changing the original backup timestamp.
- Record the capture timestamp and save receipt. If export, validation or saving
  fails, STOP before the production action and explain the concrete blocker.
- For schema/data-affecting changes, prepare a restore kit and test restoration
  in an isolated PostgreSQL environment before proceeding. Never test restoration
  by deleting, overwriting or importing into production.
- Never put patient data, personal card links, gift codes or server credentials
  into GitHub, logs, screenshots, or public output. Data backups remain private.
- Preserve card tokens, gift codes, IDs, balances, historical transactions,
  archived records, notification settings and notification deduplication history.
- Review authorization, secret exposure and affected access paths on every
  release. Run focused tests and existing security checks appropriate to the change.
- A new backup is a point-in-time snapshot, not continuous recovery. Do not claim
  scheduled backups, full infrastructure recovery or zero data loss unless proven.

No changes to customer-facing cards or URLs unless Yaniv explicitly requests them.


Display dates as DD.MM.YYYY in every UI language. Use DateInput for editable
dates so browser locale cannot switch their visible order; keep database and
API values as YYYY-MM-DD. Never migrate stored dates for a presentation change.
