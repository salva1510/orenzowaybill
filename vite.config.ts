// Lovable Vite config already includes the TanStack, React, Tailwind, and Nitro plugins.
// Do not add duplicate plugins here.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  // Nitro generates .output/server/wrangler.json.
  // Cloudflare Preview deployments require a top-level previews block in that file.
  // Dashboard Preview Base settings alone do not add this block to generated config.
  nitro: {
    cloudflare: {
      wrangler: {
        name: "orenzowaybill",
        previews: {},
      },
    },
  },
  tanstackStart: {
    server: { entry: "server" },
  },
});
