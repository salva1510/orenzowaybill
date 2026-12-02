<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Use shared receiptTitle and isValuableReceipt rules based on the sum of saved unit prices times whole-number quantities for preview, text, and Bluetooth receipts, so headings and heading highlights agree across print formats.
- Login is optional: the POS stays fully usable signed-out with device-local data; signing in runs a one-time merge (local data uploaded, never discarded, products matched by name) and afterwards pushes changed rows only so cross-device deletions are not resurrected. Single auth subscription lives in src/lib/auth-store.ts.
- Roles live in public.user_roles (admin/user, checked via has_role); new signups get "user" by trigger. Admins create packing_orders assigned to one packer; packers only read their own and mark packed through the set_order_packed function, so they cannot edit order contents.
- The app opens on a mode picker at "/" that asks pack orders or print products; the selling screen lives at /pos and packing at /orders, and signed-in non-admins skip the picker straight to /orders so packers never reach the selling screen.
