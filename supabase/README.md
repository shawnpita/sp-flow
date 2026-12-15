# SP-Flow Push Notifications — Supabase setup

SP-Flow uses browser-native Web Push with VAPID and one Supabase Edge Function. No Firebase project is required. The public VAPID key is returned by the function; the private VAPID key stays in Supabase Secrets and must never be committed to GitHub.

## 1. Link the existing Supabase project

Run these commands from the repository root:

    supabase login
    supabase link --project-ref wburofbjvlexogtyleto

## 2. Apply the database migration

    supabase db push

The migration creates sp_push_subscriptions and sp_notifications. Browser clients cannot read or write these tables directly; the Edge Function uses the server-side service-role key.

## 3. Generate VAPID keys

Install Deno if it is not already installed, then run this in PowerShell:

    $vapidKeys = (deno run --allow-net .\supabase\scripts\generate-vapid-keys.ts | Out-String).Trim()

Keep the JSON output private. It contains the VAPID private key. Do not paste it into source code, commit it, or share it in an issue.

## 4. Configure Supabase Secrets

Use the exact email address of the Supabase user who will be allowed to send broadcasts:

    supabase secrets set "SP_FLOW_VAPID_KEYS=$vapidKeys" "SP_FLOW_VAPID_SUBJECT=mailto:YOUR_ADMIN_EMAIL" "SP_FLOW_ADMIN_EMAILS=YOUR_ADMIN_EMAIL"

Replace YOUR_ADMIN_EMAIL in both places with the approved Supabase Auth email. Multiple approved emails can be comma-separated in SP_FLOW_ADMIN_EMAILS.

Keep the VAPID key pair stable. Replacing it later invalidates existing browser subscriptions; users would need to turn notifications off and enable them again.

## 5. Deploy the Edge Function

    supabase functions deploy sp-push

The function keeps JWT verification enabled. Any device may register or remove its own browser push endpoint, but sending a broadcast requires a valid Supabase user whose email is in SP_FLOW_ADMIN_EMAILS (or whose Supabase app_metadata.role is admin). The local SP-Flow admin passcode alone is deliberately insufficient to send broadcasts.

## 6. Enable notifications in SP-Flow

1. Open the published SP-Flow PWA over HTTPS.
2. Open Menu, then Notifications.
3. Select the update types this device should receive.
4. Press Enable notifications and grant browser permission.
5. Sign into SP-Flow Admin using the approved Supabase email.
6. Open Profile, Admin Dashboard, then Push Notifications to send a broadcast.

## Notification types

- Announcements
- New tools and features
- Studio activity
- Audio processing
- Maintenance
- Account and security

The default subscription selects all six types. Each device can change its own preferences. Admin broadcasts can either respect those preferences or target every opted-in device.

## Operational notes

- Push delivery requires HTTPS, an active service worker, notification permission, and a browser/device that supports Web Push.
- iPhone/iPad users must add the PWA to the Home Screen before enabling web push.
- An installed app may need to be reopened once after a service-worker update.
- Notification read status is stored locally on each device. Broadcast history is shared.
- Do not put passwords, private project files, access tokens, or other sensitive content in push messages.
- The @negrel/webpush library implements RFC 8291/RFC 8292 using Web Crypto. Its maintainer notes that it has not been reviewed by cryptography specialists. Keep this first release to non-sensitive app announcements and review the library/security posture before using it for sensitive or high-assurance messages.


# AI Audio Stems and Flow Code Changes

## 1. Configure hosted source separation

Audio Remix Studio uses the hosted Replicate Demucs model for actual neural source separation. The browser-side Mid/Side/crossover utility remains in the codebase for legacy tests and lightweight local processing; it is not presented as neural source separation.

Create a Replicate API token in your Replicate account, then add it to the existing Supabase project secrets. Run this from the repository root in PowerShell or a terminal:

    supabase secrets set "REPLICATE_API_TOKEN=YOUR_REPLICATE_API_TOKEN"

Replace the placeholder locally. Never paste the token into chat, GitHub, source files, or a client-side environment variable. The token is read only by the `audio-separate` Edge Function.

Optional: pin a different compatible Replicate model version through `REPLICATE_DEMUCS_VERSION`. The code includes a pinned default version, so this secret is not required.

## 2. Apply the audio storage migrations

The migrations create a private `sp-audio-stems` bucket, user-scoped Storage policies, and the `audio_stem_jobs` table with row-level security:

    supabase db push

The active SP-Flow Supabase project already has these migrations applied. The output bucket limit is 100 MB per file; the studio currently accepts source audio up to 50 MB. Each user's files are kept under that user's UUID folder. Separated WAV files consume the project's Supabase Storage quota.

## 3. Deploy the audio separation function

The active function is `audio-separate`, with JWT verification enabled:

    supabase functions deploy audio-separate

The browser uploads the source to private Storage, creates a short-lived signed URL, and requests a Replicate prediction through the Edge Function. The function checks the signed source belongs to the user's private bucket, tracks the prediction, and proxies result downloads. The browser stores the final WAV stems back into private Storage.

Available models:
- `htdemucs`: standard four stems (vocals, drums, bass, other).
- `htdemucs_ft`: fine-tuned four-stem model.
- `htdemucs_6s`: six stems (vocals, drums, bass, other, guitar, piano).

The six-stem model separates guitar and piano, but piano extraction is not consistently strong. Standard four-stem separation does not split lead and backing vocals into separate files. Model processing is usage-based and billed by Replicate; check the current model pricing before processing large batches. Failed configuration is reported in the studio rather than silently generating fake AI stems.

New audio imports can be automatically separated. Restoring an existing project does not automatically rerun a billable model. Use the track's **Separate with AI** or **Re-separate with AI** action to process an older track or switch models.

## 4. Flow code proposal model

The project Flow copilot can build a complete replacement for a selected supported source file, then send it through an independent static review model. It uses the existing Cloudflare Workers AI credentials already required by `sp-assistant`. The default code model is `@cf/qwen/qwen2.5-coder-32b-instruct`; override it with the optional secret:

    supabase secrets set "SP_FLOW_CODE_MODEL=@cf/qwen/qwen2.5-coder-32b-instruct"

The code proposal action is restricted to supported source-file extensions and bounded input/output sizes. It never writes over the original file or executes generated code. The user can save a proposed copy in the project or insert it into the code editor they last focused, then review it and run the tool manually.

## Operational notes

- Replicate and Cloudflare model usage may incur provider charges. Keep tokens private and review current provider pricing/limits.
- Keep source uploads and separated outputs private. Do not make the audio bucket public.
- A project restore loads cached stems from private Storage; missing cached output is not silently replaced with heuristic separation.
- Check GitHub Actions after modifying the browser modules or Supabase Edge Functions.
