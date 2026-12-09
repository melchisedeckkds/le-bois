import path from "node:path";
import fs from "node:fs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { VitePWA } from "vite-plugin-pwa";

// Écrit dist/worker-config.json : le Worker d'aperçu des liens y lit l'adresse Supabase et la clé PUBLIQUE (anon),
// déjà présentes dans l'application. Aucune clé secrète n'est concernée.
function workerConfig(mode) {
  return {
    name: "le-bois-worker-config",
    apply: "build",
    closeBundle() {
      const env = loadEnv(mode, process.cwd(), "VITE_");
      const url = process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL;
      const key = process.env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
      if (!url || !key || !fs.existsSync("dist")) return;
      fs.writeFileSync("dist/worker-config.json", JSON.stringify({ url, key }));
    },
  };
}

export default defineConfig(({ mode }) => ({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  plugins: [
    workerConfig(mode),
    tanstackRouter({ target: "react", autoCodeSplitting: true, generatedRouteTree: "./src/routeTree.gen.ts" }),
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "LE BOIS",
        short_name: "LE BOIS",
        description: "Le réseau social des étudiants camerounais. Chill ou Mesquin, un seul compte.",
        id: "/",
        lang: "fr",
        categories: ["social"],
        start_url: "/bois",
        scope: "/",
        display: "standalone",
        display_override: ["standalone", "minimal-ui"],
        orientation: "portrait",
        background_color: "#14110F",
        theme_color: "#14110F",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        // Notifications sur le téléphone : gestionnaires « push » et « clic » (public/push-sw.js)
        importScripts: ["push-sw.js"],
        cleanupOutdatedCaches: true,
        navigateFallback: "/index.html",
        // Les appels Supabase (API, stockage) ne sont JAMAIS mis en cache : contenu privé.
        navigateFallbackDenylist: [/^\/api\//, /^\/worker-config\.json$/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.hostname.endsWith(".supabase.co"),
            handler: "NetworkOnly",
          },
          {
            urlPattern: ({ url }) => url.origin === "https://fonts.gstatic.com" || url.origin === "https://fonts.googleapis.com",
            handler: "StaleWhileRevalidate",
            options: { cacheName: "fonts", expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
    }),
  ],
  build: { sourcemap: false, chunkSizeWarningLimit: 900 },
}));
