# Card business data backups

The administrator can use **הורדת גיבוי** on `/admin` to download a consistent
JSON snapshot. The read-only `export_card_backup()` RPC validates the clinic owner,
uses the caller's existing RLS permissions, and has no anonymous execution grant.
The file contains all active and archived clients, original personal links,
balances, transactions, gifts and their original codes, notification settings and
notification deduplication logs, with business schema metadata.

Downloading sends a file to the browser; the operator must retain it in a private,
durable location. This is an on-demand backup, not a scheduled daily service.

## Prepare and verify a restore kit

Run `python3 scripts/prepare-backup.py downloaded-backup.json restore-kit`.
The command validates table coverage and transaction relationships, then writes:

- `snapshot.json`: complete, readable business data and schema metadata.
- `01-create-business-schema.sql`: schema reconstruction for an EMPTY isolated
  Supabase target, including constraints, indexes, functions, RLS policies and grants.
- `02-restore-business-data.sql`: exact original rows and card numbering sequence;
  refuses nonempty tables and verifies all restored values before committing.
- `manifest.json`: timestamp, record counts and SHA-256 file checksums.

First restore into an isolated test target. On a new Supabase project, run schema
then data. On an existing EMPTY compatible schema, run data only. These scripts
never delete or overwrite records. For a partially damaged production database,
review and reconcile affected records individually after successful isolated
restoration; do not clear live tables to make the restore scripts run.

Before running any SQL, validate the manifest checksums and identify the intended
target. Take a fresh backup of the target before any real recovery operation.
Disable application jobs until restoration and notification history are verified.

## Coverage and limits

This is a business-data backup, not a full Supabase cluster dump. Auth passwords,
sessions, platform internals, hosting secrets, Google Calendar and file Storage
objects are not included. A replacement project requires separately configuring
Auth/administrator identity and server environment variables. Existing card URLs
continue to use the original tokens; a replacement host must retain the original
public domain. Empty Storage was confirmed for the baseline backup.

The first recovery drill restored all five tables, compared every row and field,
and reconstructed constraints, RLS policies, RPCs and the numbering sequence in an
isolated PostgreSQL-compatible PGlite instance. A real platform disaster recovery
still requires the separate Auth and hosting configuration steps above.
