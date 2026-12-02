# Roadmap

## Account login + cloud sync (in progress)
- [x] Enable Lovable Cloud, email auth, Google sign-in
- [x] Database: profiles, products, print_history (user-scoped RLS)
- [x] Cloud sync library (merge device-local data up, pull account data down)
- [x] Auth pages: /auth (sign in / sign up + Google), /forgot-password, /reset-password
- [x] Account button + sheet in POS header (name edit, sign out)
- [x] Wire sync into index.tsx (products + print history; keep device-local fallback)
- [x] Root auth listener + verify build/preview
- [x] Fix: profile name seeded from signup; fixed one-shot push bug (skip flag swallowed the next print record); verified sign-up, sign-in, print push, cross-device pull, sign-out

## Print history retention (done)
- [x] Keep only the latest 14 days of prints: trim device history on open/reopen, clear older account rows on sign-in sync, note it in the Print History modal

## Admin / packer roles (done)
- [x] Admin + user roles, packing orders assigned to a packer, packer marks packed, Team tab to promote admins

## Order ID# (done)
- [x] Sequential Order ID# on every packing order, shown below the buyer name on the order card (admin + packer views)

## Marketplace folders (done)
- [x] Shopee / TikTok / Lazada / Instant folder buttons with counts in Packing Orders (admin + packer views), filtered by the order's MOP
