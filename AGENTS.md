# Kamama cards: data preservation and release rules

Yaniv requires a NEW, verified, durable data backup immediately before every
production-affecting action by an agent, including deployment and schema/data
changes. Data changes continuously; an earlier backup is not sufficient.

- Read-only inspection and local edits/tests do not require a production backup.
- Immediately before each production mutation, export a consistent snapshot of
  all five business tables using `public.export_card_backup()` under the actual
  owner's authenticated identity, or the equivalent read-only snapshot query.
- Validate table coverage, unique IDs, history/client relationships and row counts.
- Save the snapshot outside the live database in the user's private saved files
  or another explicitly authorized durable backup destination. Do not rely on
  scratch files, GitHub source history, or a provider plan as a data backup.
- Record the timestamp and save receipt. If export, validation or durable saving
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
