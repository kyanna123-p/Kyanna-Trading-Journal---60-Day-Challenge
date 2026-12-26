# Focus Journal redesign

Four main pages: Trade, Journal, Performance, Resources. The original planner is available from Journal; prior studies, calendar and settings remain reachable through Resources.

Trade opens a single-step trend workflow: Daily, 1H, 15M, 5M and risk. A conflicting trend or unanswered requirement remains in the current step. A waiting setup is saved to the existing daily record. Previously confirmed same-session context can be reused, with Refresh trend available. Capture entry/exit via image upload or paste while on the appropriate step. Capture timestamps are not broker execution timestamps. No order placement is supported.

The journal saves immediately to the existing local data key. Cloud sync continues to use the existing optional automatic sync setting. Entry and exit images are stored privately when cloud sync is enabled. Back up the existing journal before rolling out; no migration or reset is necessary.

## Enable screenshot extraction
1. Restore or identify the correct active Supabase trading journal project and confirm its existing auth and storage configuration. Do not use an unrelated project.
2. Deploy `supabase/functions/analyze-trade-screenshot/index.ts` as `analyze-trade-screenshot` with JWT verification enabled.
3. Add `OPENAI_API_KEY` and `SCREENSHOT_AI_ALLOWED_EMAILS` to Supabase Edge Function secrets using the dashboard or CLI, never in browser code or the repository. Set the allowlist to the confirmed journal account email (comma-separated only if additional accounts are intentionally authorized). Optionally set `OPENAI_VISION_MODEL` to a supported image-capable model. Consider project-specific API usage limits before enabling.
4. Sign in to the journal and enable Screenshot AI in Settings. Images will be transmitted to the configured AI service for extraction. Only enable if approved.
5. Review suggested fields in Journal before applying them. Unknown values remain blank. The backend is deployed to the trading journal Supabase project; live extraction still needs secrets and an authenticated test.

## Verification
Run `node test-focus-vm.cjs` to check state transitions, waiting, capture pairing, history and performance. This uses simulated DOM and images; browser and live cloud regression tests are still required before production. Existing trade and planner data is not rewritten.

Performance reports recorded net P/L, fees, trade frequency, and instrument / direction breakdown; missing values are excluded, and original planner records are shown separately to avoid double counting.
