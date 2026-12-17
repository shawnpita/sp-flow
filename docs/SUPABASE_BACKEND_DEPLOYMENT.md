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

## Storage egress notes

Recent Supabase request logs (the available recent log window, not the billing-period meter) identified about 2.56 GB of cached responses from public image GETs:

- GIF: about 1.58 GB across 274 cache hits.
- JPEG: about 555 MB across 816 cache hits.
- PNG: about 420 MB across 154 cache hits.

Some especially large referenced files include a 24.5 MB Code Bench GIF, a 16.5 MB Explore category GIF, an 8.7 MB C-force renderer GIF, and a 6.2 MB sports-category GIF. These explain why cached egress can grow even while the database and storage-capacity meters remain below their limits.

Current rendering paths defer off-screen image thumbnails. New static JPEG/PNG uploads larger than 512 KB are converted to WebP in capable browsers, capped at a 2400-pixel longest edge, only when the result is at least 10% smaller. APNG animation is detected and preserved; GIFs are never flattened or rewritten.

Existing public assets are not deleted or silently replaced. Large GIF assets must be deliberately replaced from the Admin UI with smaller optimized animations or static images to reduce their future delivery size. Historical egress already served is not reversible. The current Supabase grace-period notice says it ends on 15 January 2027; the resource quota needs to remain below its limit after that date to avoid possible 402 restrictions.
