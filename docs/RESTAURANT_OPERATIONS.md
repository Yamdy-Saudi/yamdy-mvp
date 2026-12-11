# Restaurant operations

The implementation branch opens `/operations` at the site root. The design walkthrough remains at `/workflow-preview`.

## Workspace access

Restaurant owners register with Supabase Auth. The authenticated registration RPC creates the workspace, its first brand, the owner membership and the pending registration in one transaction. Yamdy Operations activates the registration from its staff queue. The owner can then create branches, invite managers and change their access.

Restaurant managers can read orders and claims for every active branch. Branch managers can read their assigned branch. Owners create a private invitation link and share it with the intended manager. Links expire after seven days and are bound to the invited email. Reissuing an invitation invalidates its previous link. Owners can suspend or restore manager access. The workflow uses the existing Supabase Auth confirmation configuration.

## Hosted setup

1. Apply the two committed migrations, in order, through the project-scoped `supabase_yamdy` MCP and verify migration history. Run the existing PGlite suite for isolation checks before rollout.
2. Provision Yamdy staff by adding a separate version-controlled migration that inserts approved existing Auth user IDs into `private.restaurant_operations_staff`. Staff membership uses the Auth user ID. Staff can review registrations and configure evidence sources. Their staff role alone grants no access to restaurant orders, claim records or photos.
3. Deploy the `restaurant-evidence` Edge Function with the options from `supabase/config.toml`. Its RPC requests verify user JWTs through PostgREST. Keep the Supabase service role and the Google credential on the Edge runtime.
4. Configure `RESTAURANT_GOOGLE_SERVICE_ACCOUNT` with a Google service-account JSON credential from an approved Google Cloud project. Enable the Google Sheets and Drive APIs. Give the service account Viewer access to the existing workbook and the restaurant's evidence folder only. Each restaurant needs its own workbook and evidence folder. Confirm the capture workflow's timestamp timezone. The spreadsheet locale and timezone can differ from the timezone used by the bot.
5. In **Operations**, open the active restaurant's **Evidence source**. Enter the spreadsheet ID, the Drive folder ID and the source timestamp timezone. Owners create branches using the names recorded in the workbook's **Operator Branch** column. Run **Sync tab** for the relevant month and continue until the last page. Review skipped counts, correct branch setup or source data, and re-sync the tab if needed.

## Evidence sync

The Edge Function reads the workbook and Drive files through read-only Google scopes. It consumes the existing monthly `YYYY-MM` tabs and preserves the workbook's `OK`, `Items mismatch` and `Needs review` statuses. Each upload is keyed by its Drive file ID. Order lookup groups submissions by restaurant, operator branch, app, and full order ID. Uploads with unreadable IDs remain separate. The **Snapshot uploaded by** label comes from the **Operator** column. The importer skips rows it cannot safely attribute to a configured branch or identify by file ID. It excludes the separate customer name and phone columns.

For automatic polling, set `RESTAURANT_SYNC_KEY` to a random secret of at least 32 characters in the Edge runtime and in an approved scheduler. Have the scheduler POST to `/functions/v1/restaurant-evidence` with `x-restaurant-sync-key` and the body `{"action":"sync","workspace":"<workspace UUID>"}`. Each call processes up to 500 rows in the current month and advances the stored cursor atomically with the import. Pass `"tab":"YYYY-MM"` for historical backfill and `"tab":"Appeals"` to reconcile claims. Monthly tabs are expected to append rows continuously. Use a manual re-sync to reconcile edits or previously skipped rows behind the cursor. The Google Drive check enforces file retention at image access time, even between syncs.

Managers can view and search claim records from an authorized populated `Appeals` tab. The reviewed workbook's `Appeals` tab is empty. The importer expects the headers **Claim ID**, **Order ID**, **App**, **Branch**, **Reported At**, **Reason**, **Status**, and optionally **Charge (SAR)** and **Notes**. IDs should be stored as text. Use `YYYY-MM-DD HH:mm:ss` source timestamps. Claim statuses are copied from the source. Yamdy links a claim to evidence by exact full order ID, app and branch within the same restaurant. Source records can be imported without any corresponding photo.

## Verification

Run `npm run test:unit`, `npm run test:db`, `npm run typecheck` and `npm run build`. Verify staff activation, ownership, cross-restaurant access, branch assignment and photo access in the hosted environment before onboarding a client. Hosted verification depends on the project-scoped MCP, approved staff identities, Google sharing and valid Edge secrets.
