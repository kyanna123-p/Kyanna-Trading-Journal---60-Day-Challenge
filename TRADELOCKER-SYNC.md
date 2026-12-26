# GenesisFX TradeLocker sync (personal journal)

The `sync-tradelocker` Supabase Edge Function is deployed with JWT verification enabled. It verifies the authenticated confirmed journal email against a dedicated owner email secret. It uses a fixed TradeLocker hostname, GENFX server, one authentication POST, and only GET endpoints for account discovery, configuration, instrument metadata, open position checks and order history. No trade execution, edits, or closures. No credentials or broker tokens are returned to the browser. TradeLocker credentials may permit trading outside this integration; use a CSV import instead if you do not want to store them on the backend. Do not paste them into chat or commit them.

## Add Edge Function secrets
- TRADELOCKER_ALLOWED_EMAIL — confirmed email used to sign into the journal.
- TRADELOCKER_EMAIL — GenesisFX TradeLocker trading login email.
- TRADELOCKER_PASSWORD — GenesisFX TradeLocker **trading** password (not the client portal password).
- TRADELOCKER_ENV — optional; defaults to live for GENFX challenge. Set demo only for practice accounts.

Use Supabase dashboard > Edge Function Secrets. Then sign into the journal on the device you use, open Journal > Sync TradeLocker, connect/load accounts, choose account and range, preview history, review potential screenshot duplicates and import confirmed positions. Existing imported records update by stable environment/account/position identity. Possible screenshot matches are deferred until explicitly linked or separately imported; original images, analysis and notes are preserved. If cloud autosave is enabled, the same existing sync rules apply.

## Data limitations
This first version is manual sync, not a background scheduler. It reconstructs fully closed positions using configured order-history columns, weighted execution prices, and order last-modified timestamps. Entries older than the selected interval or incomplete / ambiguous groups can be excluded; choose a longer range if needed. API history pagination is split on hasMore; an excessively large response fails rather than quietly truncating. It imports USD accounts only. Monetary values are included only when explicit net P/L, commission, or swap fields are present; missing amounts remain blank and do not count as zero. Broker history may not expose these amounts; use a broker statement or screenshot for them. Existing screenshots without exact broker IDs require user match confirmation; duplicate broker IDs are never imported twice.

## Verification
Run `node supabase/functions/sync-tradelocker/test-normalize.mjs` for weighted closes, duplicate large identifiers, missing monetary values, and incomplete/open positions. Client workflow smoke tests use a mocked API, including matching screenshots and repeated sync. Actual GenesisFX response fields and account access need to be verified once the owner enters credentials and starts a preview.
