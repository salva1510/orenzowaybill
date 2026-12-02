# Orenzo Print Waybill — Original Lovable Migration

## Goal
Port the original Lovable application into this repository while preserving its existing Supabase project, accounts, products, print history, and packing orders.

## Safety rules
- Keep the existing Supabase project; do not create or switch to a new database.
- Do not run the historical SQL migrations against the live database unless schema inspection proves a specific migration is still required and it is reviewed first.
- Never commit `.env`, service-role keys, passwords, or other secrets.
- Keep the migration isolated on `migration/original-lovable-app`; do not replace `main` until build and data-preservation checks pass.

## Required Cloudflare environment variables
Set these from the existing Lovable project's environment configuration (never paste secret values into Git):
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`

## Validation checklist
- [ ] Original application source is ported.
- [ ] Production build succeeds.
- [ ] Existing user login works.
- [ ] Existing products and print history load from the same Supabase project.
- [ ] Packing orders, admin/packer permissions, and status updates work.
- [ ] Receipt/waybill printing and Bluetooth printer flow are tested.
- [ ] PWA install and offline shell are retained.
- [ ] Cloudflare deployment is verified before merging to `main`.

## Existing source features to preserve
POS catalog and cart, product/category management, customer and payment details, receipt/waybill printing, print history, Supabase authentication and cloud sync, packing marketplace queues, admin/packer roles, and Bluetooth thermal printing.
