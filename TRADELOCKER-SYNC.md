# GenesisFX TradeLocker sync (personal journal)

The `sync-tradelocker` Supabase Edge Function is deployed with JWT verification enabled. It verifies the authenticated confirmed journal email against a dedicated owner email secret. It uses one of two fixed TradeLocker environment hostnames, a configured server (GENFX by default), one authentication POST, and only GET endpoints for account discovery, configuration, instrument metadata, open position checks and order history. No trade execution, edits, or closures. No credentials or broker tokens are returned to the browser. TradeLocker credentials may permit trading outside this integration; use a CSV import instead if you do not want to store them on the backend. Do not paste them into chat or commit them.

## Add Edge Function secrets
- TRADELOCKER_ALLOWED_EMAIL — confirmed email used to sign into the journal.
- TRADELOCKER_EMAIL — GenesisFX TradeLocker trading login email.
- TRADELOCKER_PASSWORD — GenesisFX TradeLocker **trading** password (not the client portal password).
- TRADELOCKER_ENV — specifies which environment the legacy TRADELOCKER_EMAIL and TRADELOCKER_PASSWORD belong to (defaults to live). Set demo if those credentials are only for Demo, or both if the same credentials are valid in Live and Demo. Saved connection defaults to Demo when both is selected.
- TRADELOCKER_LIVE_EMAIL and TRADELOCKER_LIVE_PASSWORD — optional dedicated Live credentials; required to connect Live when legacy credentials are assigned to Demo only.
- TRADELOCKER_DEMO_EMAIL and TRADELOCKER_DEMO_PASSWORD — optional dedicated Demo credentials; required to connect Demo when legacy credentials are assigned to Live only.
- TRADELOCKER_SERVER, TRADELOCKER_LIVE_SERVER, TRADELOCKER_DEMO_SERVER — optional server overrides; defaults to GENFX.

Shared credentials are used in both environments only when the owner explicitly sets TRADELOCKER_ENV=both; otherwise separate credentials are required. Environment-specific credentials override shared credentials. Use the Saved connection option to retain the existing configuration.

Use Supabase dashboard > Edge Function Secrets. Then sign into the journal on the device you use, open Journal > Sync TradeLocker, choose Live or Demo, connect/load accounts, choose account and range, preview history, review potential screenshot duplicates and import confirmed positions. Existing imported records update by stable environment/account/position identity. Possible screenshot matches are deferred until explicitly linked or separately imported; original images, analysis and notes are preserved. If cloud autosave is enabled, the same existing sync rules apply.

## Data limitations
This first version is manual sync, not a background scheduler. It reconstructs fully closed positions using configured order-history columns, weighted execution prices, and order last-modified timestamps. Entries older than the selected interval or incomplete / ambiguous groups can be excluded; choose a longer range if needed. API history pagination is split on hasMore; an excessively large response fails rather than quietly truncating. It imports USD accounts only. Monetary values are included only when explicit net P/L, commission, or swap fields are present; missing amounts remain blank and do not count as zero. Broker history may not expose these amounts; use a broker statement or screenshot for them. Existing screenshots without exact broker IDs require user match confirmation; duplicate broker IDs are never imported twice.

## Verification
Run `node supabase/functions/sync-tradelocker/test-normalize.mjs` for weighted closes, duplicate large identifiers, missing monetary values, and incomplete/open positions. Client workflow smoke tests use a mocked API, including matching screenshots and repeated sync. Actual GenesisFX response fields and account access need to be verified once the owner enters credentials and starts a preview.
