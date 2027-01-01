# Monthly monetization policy guide

The Social Readiness Lab shows a publishing guide from the last successful confirmation for each platform. The bundled guide provides the starting content before the first scheduled check.

1. Apply the migration for `monetization_policy_guides` and deploy `social-intelligence` and `refresh-monetization-policy`.
2. In Supabase Vault, set `monetization_policy_refresh_url` to the hosted `/functions/v1/refresh-monetization-policy` URL and `monetization_policy_refresh_secret` to the same value as the worker's `LOVABLE_CRON_SECRET`. Keep the secret out of chat, code and request logs. The refresh Edge Function validates this bearer token. It uses the existing `OPENAI_API_KEY` when official text has changed.
3. Confirm that Supabase Cron shows ten `monetization-policy-*` jobs. They run on the first of each month in staggered slots starting at 08:00 UTC. A manual invocation can use the same authenticated endpoint with `{"platform":"youtube"}` or another platform ID.

Each run checks one platform. An unchanged set of official documents advances the confirmation date without an AI request. When text changes, a complete set of two to ten cards in each section replaces the old snapshot only after each card's evidence is found on an official source. Evidence is discarded after validation. A failed fetch or validation keeps the previous cards and timestamp. To diagnose an overdue confirmation, inspect the corresponding Cron HTTP response and the refresh function's logs.
