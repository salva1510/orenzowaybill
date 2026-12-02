# Orenzo Print Waybill

A React + Vite starter project for the Orenzo Cheese Print Waybill System.

## Included
- Admin and packer views (switch role from the top-right selector)
- Admin order creation and packer assignment
- Packer queue filtered to the selected packer
- Search by buyer, Order ID, MOP, or product
- Platform filters: Shopee, TikTok, Lazada, Instant
- Mark order as packed
- Order details and print-friendly waybill
- CSV import/export (duplicate Order IDs are skipped)
- Responsive desktop and mobile layout
- Browser localStorage persistence for the starter/demo version

## Run locally
Install Node.js 18+ then:

```bash
npm install
npm run dev
```

## Build for deployment
```bash
npm run build
```
Deploy the generated `dist` folder using GitHub Pages, Cloudflare Pages, Vercel, or another static host.

## Important data / backend note
This starter currently stores orders in the browser's localStorage. That means data is local to each browser/device and is not shared between admins and packers. Before using this as the live production system, connect a shared database and authentication provider (for example Supabase), then replace the localStorage functions in `src/App.jsx` with database reads/writes and enforce admin/packer permissions server-side. The original Lovable project's private database/auth settings cannot be copied from its public URL alone.

## GitHub
Create a new GitHub repository, extract this ZIP, then upload/commit the project files. Do not upload `node_modules` or `dist`.
