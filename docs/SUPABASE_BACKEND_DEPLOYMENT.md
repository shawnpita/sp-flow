# SP-Flow Supabase backend deployment

## Production deployment

The `Verify SP-Flow` workflow runs tests and type-checks the Edge Functions. After those checks pass on `main`, its production deployment job:

1. Deploys all four functions from `supabase/functions`.
2. Downloads each deployed function back from the linked Supabase project using the Supabase CLI.
3. Compares the downloaded source tree with the checked-in source using `diff -ru`.
4. Fails the workflow if the remote function source differs from GitHub.

This makes a successful production run evidence that the deployed backend source matches the commit that triggered it.

### Required GitHub secret

Add this repository Actions secret:

- `SUPABASE_ACCESS_TOKEN`: a Supabase Personal Access Token with permission to deploy and download Edge Functions.

The production project reference is `wburofbjvlexogtyleto` and is already present in `supabase/config.toml`.

The deploy job is restricted to pushes to `main` and manual workflow runs against `main`. Pull requests run tests but do not deploy to production.

### JWT verification

Keep the existing settings in `supabase/config.toml`:

- `sp-assistant`: `verify_jwt = true`.
- `sp-flow-agent`: `verify_jwt = true`.
- `audio-separate`: `verify_jwt = true`.
- `sp-push`: `verify_jwt = false` (the function performs its own request authentication and admin checks).

Do not add `--no-verify-jwt` to these deployments. The CLI reads the per-function configuration from this repository.

## Database migrations

The deployment job deliberately does not run `supabase db push`. Database migrations are stateful production changes and must be reviewed and applied deliberately. Every production migration must also be committed under `supabase/migrations` so the repository and the live migration history remain auditable.

These migrations are already applied to the linked production project:

- `20261217214428_server_security_performance_hardening.sql`: preserves public read access to `site_data`, splits its admin write rule into INSERT/UPDATE/DELETE policies, changes the announcement RPC to SECURITY INVOKER, and adds an admin-only INSERT policy.
- `20261217214831_rls_jwt_initplan_fixes.sql`: wraps the complete `auth.jwt()` value in scalar subqueries so Postgres can evaluate JWT claims once per statement rather than per row.
- `20261219222659_account_cloud_sync_private_storage_and_shared_rate_limits.sql`: records the existing `site_data` table and public artwork bucket policies, creates the private `sp-user-files` bucket with per-user folder policies, adds the RLS-protected `user_workspace_state` table, and creates the shared per-user `consume_sp_rate_limit` RPC.
- `20261219231712_lockdown_shared_rate_limits.sql`: moves rate counters into the non-exposed `private` schema and removes direct client table access.
- `20261219232058_rate_limit_rpc_private_schema_and_rls_initplan_fix.sql`: moves the SECURITY DEFINER implementation into the non-exposed `private` schema, leaves a SECURITY INVOKER public RPC wrapper, limits execution to authenticated users, and fixes the `site_data` admin policies to evaluate JWT claims once per statement.

The account-sync/storage and both rate-limit migrations are applied to the linked production project. The GitHub workflow intentionally does not apply SQL migrations automatically; do not re-run them just to deploy Edge Functions. Review the migration history before applying future schema changes.

### Account-owned storage and sync

- `images` remains public for application artwork and public media. Do not move public icon/GIF paths into the private bucket.
- New Pouch and project-file backups use `sp-user-files`, with the authenticated user ID as the first path segment. Per-user Storage policies enforce ownership; the client issues short-lived signed URLs for private downloads.
- The private bucket limits an individual object to 100 MiB. Larger files remain local unless a future storage policy deliberately changes that limit.
- `user_workspace_state` holds each account's profile metadata, projects, Pouch metadata, saved items, tool usage, workspace sessions and a bounded recent Flow conversation history. RLS limits each row to its owning `auth.uid()`.
- Project attachments are backed up privately when added while signed in and restored on demand when a local blob is missing. Pouch files are local-first and are backed up when the user explicitly chooses Sync to Cloud.
- Existing local files created before this change are not uploaded automatically. Existing public Pouch `cloudUrl` values are retained as legacy links; newly created backups use private object paths.

### Shared AI rate limits

Both `sp-assistant` and `sp-flow-agent` call `public.consume_sp_rate_limit` using the authenticated user's JWT. Their default policy is 30 requests per user per 60-second window per function. The counter table lives in the non-exposed `private` schema, has no client grants, and is updated only through the authenticated RPC. The Edge Functions keep a short-lived in-memory fallback only when the database RPC is unavailable. The database counter is shared across Edge Function instances during normal operation.

### Google OAuth configuration

The application uses Supabase Auth's PKCE browser flow. Code changes alone cannot enable the Google provider: configure it in the Supabase dashboard and Google Cloud Console.

1. In Google Cloud Console, add this authorized redirect URI to the OAuth web client:
   `https://wburofbjvlexogtyleto.supabase.co/auth/v1/callback`
2. In Supabase Authentication → Providers → Google, enable Google and enter that OAuth client ID and client secret.
3. In Supabase Authentication → URL Configuration, set the Site URL to the canonical Pages app root and add this exact app redirect URL:
   `https://shawnpita.github.io/sp-flow/html/frontend/index.html`
4. Test the login from the deployed GitHub Pages app. The Google button returns to the current app path, and the PKCE session is restored by the shared Supabase client.

Never put the Google client secret or Supabase service-role key in browser code or GitHub Pages assets.

## Storage egress notes

Recent Supabase request logs (the available recent log window, not the billing-period meter) identified about 2.56 GB of cached responses from public image GETs:

- GIF: about 1.58 GB across 274 cache hits.
- JPEG: about 555 MB across 816 cache hits.
- PNG: about 420 MB across 154 cache hits.

Some especially large referenced files include a 24.5 MB Code Bench GIF, a 16.5 MB Explore category GIF, an 8.7 MB C-force renderer GIF, and a 6.2 MB sports-category GIF. These explain why cached egress can grow even while the database and storage-capacity meters remain below their limits.

Current rendering paths defer off-screen image thumbnails. New static JPEG/PNG uploads larger than 512 KB are converted to WebP in capable browsers, capped at a 2400-pixel longest edge, only when the result is at least 10% smaller. APNG animation is detected and preserved; GIFs are never flattened or rewritten.

Existing public assets are not deleted or silently replaced. Large GIF assets must be deliberately replaced from the Admin UI with smaller optimized animations or static images to reduce their future delivery size. Historical egress already served is not reversible. The current Supabase grace-period notice says it ends on 15 January 2027; the resource quota needs to remain below its limit after that date to avoid possible 402 restrictions.
