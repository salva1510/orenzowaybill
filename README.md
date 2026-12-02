# Orenzo Print Waybill Pro

Original Lovable TanStack Start application for Orenzo Cheese, including POS, receipt/waybill printing, packing orders, authentication, and Supabase cloud sync.

## Local development

Requires Bun (lockfile is `bun.lock`).

```bash
bun install --frozen-lockfile
bun run dev
```

Build:

```bash
bun run build
```

## Supabase

Use the existing Lovable Supabase project. Copy `.env.example` to `.env` locally and fill in the existing project URL and publishable key. Never commit `.env` or service-role credentials.

## Production safety

Do not run the SQL files in `drizzle/migrations` against the live database as part of a routine deployment. They are retained as historical schema references. Keep the existing Auth users, products, print history, packing orders, and roles.

See [MIGRATION-DEPLOYMENT.md](./MIGRATION-DEPLOYMENT.md) before configuring Cloudflare.

## Cloudflare deployment

Cloudflare Preview builds use `npx wrangler preview`. The Nitro-generated Wrangler configuration must include a top-level `previews` block. This is configured in `vite.config.ts` through `nitro.cloudflare.wrangler.previews`.
