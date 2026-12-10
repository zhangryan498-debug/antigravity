# SQLite schema migrations (M1 / U-A2)

SQLite is the M1 gate. PostgreSQL remains **experimental**; its bootstrap SQL is
not a production upgrade or rollback mechanism. No PostgreSQL or existing user
database was changed during this work.

## Startup and compatibility

`SqliteRepository` now applies consecutive, immutable migrations before serving
requests. `server/sql/migrations/sqlite/001-initial.sql` contains the existing
schema. Version 2 adds the existing `suggestions.previous_status` compatibility
column only when it is missing. New databases already have it through version 1;
unversioned current and older databases are adopted without replacing rows.
There are no business data conversions or M2 changes.

Each completed version records its name, SHA-256 and application time in
`schema_migrations`. Checksums normalize checkout CRLF to LF. Unknown future
versions, gaps, renamed migrations or changed SQL stop startup. Do not edit an
applied migration; append the next consecutive version. A 5-second SQLite busy
timeout and `BEGIN IMMEDIATE` serialize writers. Every pending migration and its
ledger entry commit in one transaction. Failures roll back the whole pending
batch, propagate to startup, and close the failed repository handle. Restart
revalidates history and does not reapply completed versions.

Keep `server/sql/migrations/sqlite/` with the server distribution. Paths resolve
relative to the module, so source tests and compiled `dist/db` use the same SQL.
The public HTTP contract and workspace schemaVersion 1 are unchanged. Database
files gain the ledger; supported legacy databases may gain `previous_status`.

## Backup and rollback rehearsal

This revision contains only additive schema changes. A future destructive change
must not run until its backup has actually been restored and verified on a
separate database. Do not rely on an untested backup or copy only a live WAL
database's main file.

`backupSqlite(db, absoluteDestination)` uses SQLite `VACUUM INTO` to include
committed WAL data in a standalone snapshot. It requires an absolute filesystem
path and reserves a new destination exclusively with mode 0600. Existing files,
including empty files, are refused. A failed backup may leave its reserved file;
do not treat that file as a completed backup or overwrite it on retry. Verify the
snapshot with a separate `DatabaseSync`, `PRAGMA integrity_check`, schema checks,
and representative row checks.

For rollback, stop every writer and close the database before restoring the
verified snapshot. Retain the upgraded copy and any sidecars for diagnosis; do
not copy an old main database over a live WAL database. Restore with the matching
old application version, or the newer application will migrate it again at
startup. These are operational instructions only: no live rollback was run.

`server/test/m1-migrations.test.ts` rehearses this entirely in fixture-owned
temporary directories: create legacy schema and WAL data, back up, restore and
verify a separate copy, migrate, stop the upgraded writer, restore its database,
then prove integrity, legacy schema and rows. It also checks transactional DDL
failure, retry, unchanged committed history, current-schema adoption, credentials
and workspace preservation. `m1-migration-regression.test.ts` exercises startup
against old/current databases and rejects invalid histories. All fixture users
and passwords are synthetic.

Run the server build before the ordinary server tests, or use the unified check.
PostgreSQL migration testing and a minimum-supported-Node runtime check remain
outside the verified SQLite gate.
