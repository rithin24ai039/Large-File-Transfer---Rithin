# Large File Transfer

A minimal SwissTransfer-inspired file and folder sharing app built with Next.js, Supabase Storage and Vercel.

## Features
- Drag and drop files and folders (folder picker supported in Chromium browsers)
- Resumable TUS uploads with progress
- Private Supabase Storage bucket
- Shareable UUID transfer links
- Seven-day expiration enforced by the API
- Daily cleanup cron removes expired objects and metadata

## Setup
1. Create a Supabase project and run `supabase/schema.sql` in its SQL Editor.
2. Copy `.env.example` to `.env.local` and fill in the Supabase URL, publishable/anon key, service-role key and a random CRON_SECRET.
3. Set `NEXT_PUBLIC_SUPABASE_URL` to `https://YOUR_PROJECT_REF.storage.supabase.co`? No: use the project API URL in `SUPABASE_URL`; the browser TUS endpoint is derived from `NEXT_PUBLIC_SUPABASE_URL`.
4. Install dependencies with `npm install`, then run `npm run dev`.
5. Add the same environment variables to Vercel before deploying.

## Security notes
- The bucket is private. Only the server uses the Supabase service-role key.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` to the browser.
- Transfer links are bearer links: anyone who has the URL can download until expiry.
- Download URLs are short-lived (one hour) and are generated only after checking the transfer expiry.
- The daily Vercel cron performs physical deletion. Expiration is also checked on every link request, so old links stop working even before cleanup runs.

## Limits
Storage quotas, per-file limits and bandwidth depend on the Supabase plan. The app currently allows up to 500 files per transfer; set a bucket file-size limit in Supabase if desired.
