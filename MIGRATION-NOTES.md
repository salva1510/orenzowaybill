# Orenzo Print Waybill Pro migration notes

This package preserves the original Lovable application source and its existing Supabase schema assumptions.

## Important data-safety rules
- Do not run the SQL migrations against the original Supabase project again. They are included as source history/reference only.
- Do not replace or reset the Supabase project.
- Keep existing Supabase Auth users, `profiles`, `products`, `print_history`, `packing_orders`, and `user_roles` data.
- Never commit `.env` or service-role keys.
- Configure the existing project's URL and publishable/anon key as deployment environment variables.

## Deployment environment
Set the following variables in the hosting provider for both build and runtime where applicable:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`

Use the values from the original Lovable project's environment settings. The `.env.example` contains placeholders only.

## Before switching production traffic
1. Install dependencies using the lockfile/package manager used by the project.
2. Run the production build and resolve any build errors.
3. Confirm the app can sign in using an existing account.
4. Confirm existing products load from the original database.
5. Confirm print history and packing orders load.
6. Confirm an existing packer account sees only assigned orders.
7. Confirm receipt and Bluetooth printing on the actual target device.
8. Only then point the production domain/Cloudflare Worker at the new build.

## Source contents
The original route pages, POS, packing orders, authentication, Supabase client/schema, cloud sync, receipt printing, Bluetooth printer helper, UI components, and database migration history are retained.
