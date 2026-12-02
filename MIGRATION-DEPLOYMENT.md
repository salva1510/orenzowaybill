# Orenzo Print Waybill Pro — deployment checklist

## Repository safety
- Work on `migration/review-uploaded-source` until all checks pass.
- `.env`, `.env.*` (except `.env.example`), and `.dev.vars` are ignored. Never commit real keys.
- No database migration is run by the build or deploy scripts.

## Cloudflare build configuration
- Framework preset: None / custom build (the app uses TanStack Start + Nitro).
- Build command: `bun install --frozen-lockfile && bun run build`.
- Do not assume a static `dist` output. The Vite config uses the Lovable TanStack config and Nitro Cloudflare target; inspect the build output before configuring deployment output or a Worker entrypoint.

## Environment variables
Set build-time variables for the existing Supabase project:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Set runtime Worker variables/secrets:
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` only if server-side admin code is deployed; store as a Cloudflare secret, never as a plain text variable or VITE_* value.

Use values from the original Lovable project's Supabase settings. Do not create a new Supabase project and do not rotate/replace keys without planning.

## Data protection
- The `drizzle/migrations` folder is historical reference only. Do not run it against production during this migration.
- Preserve existing Auth users and all existing tables/rows.
- Validate login, products, print history, packing orders, roles, receipt printing, and Bluetooth printing using existing test accounts before switching production traffic.

## Current limitations
- A GitHub source upload does not prove that the Cloudflare build succeeds.
- Deployment and existing-account verification still need to be completed in Cloudflare and the live app.
