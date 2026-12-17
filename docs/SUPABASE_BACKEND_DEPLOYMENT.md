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

- `sp-push`: `verify_jwt = false` (the function performs its own request authentication and admin checks).
- `sp-flow-agent`: `verify_jwt = true`.
- `sp-assistant` and `audio-separate`: JWT verification remains enabled by the Supabase default.

Do not add `--no-verify-jwt` to these deployments. The CLI reads the per-function configuration from this repository.

## Database migrations

The deployment job deliberately does not run `supabase db push`. Database migrations are stateful production changes and must be reviewed and applied deliberately. Every production migration must also be committed under `supabase/migrations` so the repository and the live migration history remain auditable.

The migration `20261217214428_server_security_performance_hardening.sql` is already applied to the linked production project. It:
- Preserves public read access to `site_data`.
- Splits the admin write rule into INSERT, UPDATE and DELETE policies.
- Changes the announcement RPC to SECURITY INVOKER and adds an admin-only INSERT policy.

## Storage egress notes

Recent Supabase request logs identified high cached egress from large public images in the `images` bucket, especially animated GIF tool/category assets. Current rendering paths now defer more off-screen thumbnails. New large static JPEG/PNG uploads are converted to WebP in capable browsers when the converted file is meaningfully smaller; animated GIFs are not flattened or rewritten.

Existing public assets are not deleted or silently replaced. Large GIF assets must be deliberately replaced from the Admin UI with smaller optimized animations or static images to reduce their future delivery size. Historical egress already served is not reversible.
