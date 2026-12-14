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
