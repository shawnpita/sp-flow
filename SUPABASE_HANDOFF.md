# SP-Flow Supabase Integration Handoff (`SUPABASE_HANDOFF.md`)

This handoff document details all backend requirements, database migrations, Storage buckets, RLS policies, Edge Function deployments, and environment secrets for connecting SP-Flow to a live Supabase project.

---

## 1. Project Link & Initialization

```bash
supabase login
supabase link --project-ref wburofbjvlexogtyleto
```

---

## 2. Database Migrations (`supabase/migrations/`)

Apply all database migrations to provision required tables (`audio_stem_jobs`, `sp_push_subscriptions`, `sp_notifications`, `site_data`) with Row Level Security (RLS) enabled:

```bash
supabase db push
```

### Proposed Schema & Policies Summary
- **`audio_stem_jobs`**: Stores hosted audio separation jobs, model metadata, and completion manifests.
  - *RLS*: Users can only read/write their own jobs (`auth.uid() = user_id`).
- **`sp_push_subscriptions`**: Stores Web Push endpoint subscriptions per user/device.
  - *RLS*: Service role access only for broadcast dispatch; client-side insert/delete for user endpoints.
- **`sp_notifications`**: Persistent notification history and broadcast records.
- **`site_data`**: Main application state JSON payload (`id = 'main'`).

---

## 3. Storage Buckets & Policies

SP-Flow uses two primary storage buckets:
1. **`images`**: Public bucket for profile avatars and shared tool assets.
2. **`sp-audio-stems`**: Private user-scoped bucket for separated audio stems and project stem completion manifests (`stem_manifest.json`).

### Storage Policies (SQL snippet)
```sql
-- Ensure private audio stems bucket
INSERT INTO storage.buckets (id, name, public) VALUES ('sp-audio-stems', 'sp-audio-stems', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- Policy: Users can manage their own folder in sp-audio-stems
CREATE POLICY "Users manage own audio stems" ON storage.objects
FOR ALL USING (
  bucket_id = 'sp-audio-stems' AND auth.uid()::text = (storage.foldername(name))[1]
) WITH CHECK (
  bucket_id = 'sp-audio-stems' AND auth.uid()::text = (storage.foldername(name))[1]
);
```

---

## 4. Edge Functions & Secrets Deployment

SP-Flow deploys server-side logic via Supabase Edge Functions (`sp-assistant`, `sp-push`, `sp-flow-agent`, `audio-separate`).

### Deploying Edge Functions
```bash
supabase functions deploy sp-assistant
supabase functions deploy sp-push
supabase functions deploy sp-flow-agent
supabase functions deploy audio-separate
```

### Setting Supabase Secrets
```bash
# VAPID Keys for Web Push Notifications
$vapidKeys = (deno run --allow-net .\supabase\scripts\generate-vapid-keys.ts | Out-String).Trim()
supabase secrets set "SP_FLOW_VAPID_KEYS=$vapidKeys" "SP_FLOW_VAPID_SUBJECT=mailto:b48789875@gmail.com" "SP_FLOW_ADMIN_EMAILS=b48789875@gmail.com"

# AI Model Routing and Code Proposal Config
supabase secrets set "SP_FLOW_CODE_MODEL=@cf/qwen/qwen2.5-coder-32b-instruct"
```

---

## 5. Security Assumptions & Audit Notes
- **Never expose service-role keys or private VAPID keys** in client-side browser code (`js/` or `src/`).
- Database RLS and Storage policies enforce user isolation so users can only access their own private audio stems and project workspaces.
- Broadcast push notifications require an approved admin email listed in `SP_FLOW_ADMIN_EMAILS`.
