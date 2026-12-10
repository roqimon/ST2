# ST II data audit and recovery guide

This guide is for diagnosing missing or damaged records without publishing user data. Run read-only checks first. Never put database files, exports, receipt images, screenshots, account identifiers, or credentials in this public repository or in a public GitHub issue.

## Know which data store you are checking

The older ST app and ST II use separate SQLite databases and upload folders. A successful login, a Work Order refresh, or synchronization with Bina Pertiwi does not copy expense records from one app database to the other. Review → Non-ST requests expenses for the signed-in account where `st_id IS NULL`.

If the older app contains the expense and ST II does not, first confirm the intended account mapping. User IDs can differ between the two databases. Do not copy an entire database or merge all accounts to resolve one missing list.

## First checks (read-only)

1. Record the app, signed-in account (in a private support note), approximate dates, and whether the missing items are ST or Non-ST.
2. Open the ST II health endpoint and confirm the service is responding: `/api/health`.
3. In the authenticated app, check the browser Network panel for the `GET /api/expenses?unassigned=true` response. A `401` means the session needs attention; a `5xx` means investigate the server. An empty successful response means the selected account has no rows matching the filter in ST II.
4. On the server, compare aggregate counts by account. Do not print transaction descriptions, Work Order numbers, amounts, names, or receipt paths into logs or support messages.

Example read-only Python query (run separately on each database):

```python
import sqlite3

db = sqlite3.connect("file:/path/to/data.sqlite?mode=ro", uri=True)
for row in db.execute("""
    SELECT user_id,
           COUNT(*) AS expense_count,
           SUM(CASE WHEN st_id IS NULL THEN 1 ELSE 0 END) AS nonst_count
    FROM expenses
    GROUP BY user_id
    ORDER BY user_id
"""):
    print(row)
db.close()
```

Compare account mappings privately. A matching username is a useful signal, not sufficient proof that two accounts should be merged. Confirm the intended account with the owner before moving records.

## Before a migration or repair

- Take a restorable backup of the destination database and uploads. Keep the application encryption key with the backup in a separate secure location; never commit it.
- Confirm the source account, destination account, row scope, date range, and duplicate policy.
- Check receipt files referenced by the chosen rows. A database-only copy can leave broken receipt links.
- Preserve original source records. Prefer a documented, idempotent copy into the destination so retrying does not create duplicates.
- Map foreign keys deliberately. `st_id` must remain null for Non-ST records; do not attach them to an arbitrary Surat Tugas.
- Verify aggregate counts before and after, then check the destination UI while signed in as the intended account.
- Keep the backup until the owner confirms the result.

Do not copy the full old database over ST II. It can replace newer ST II data, mix multiple users, invalidate encrypted BP credentials if the application key differs, or break relationships between expenses and Surat Tugas. Do not run destructive SQL or edit production rows without a reviewed migration script and a verified backup.

## Backup and restore

Back up the application database, receipt uploads, and `.app-secret` as one protected recovery set. `.app-secret` is required to decrypt encrypted integration credentials stored in the database. Store backups outside the Git checkout, restrict file access, and test restore in a separate non-production directory before relying on it.

SQLite may use `data.sqlite-wal` and `data.sqlite-shm` while the app is running. Use a SQLite-consistent backup method (such as SQLite's backup API or `VACUUM INTO`) instead of copying only the main database file while it is active. Record the backup time and source app privately. Never upload the backup set to GitHub.

## Public repository safeguards

The repository `.gitignore` excludes environment files, application keys, SQLite files and sidecars, uploads, logs, and backup/export files. Before every push, review `git status` and `git diff --cached`; if any private data or secret was committed, treat it as exposed and rotate the affected credentials. Removing a file in a later commit does not erase it from Git history.
