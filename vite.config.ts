import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  build: {
    rollupOptions: { output: { manualChunks: { validation: ["zod"] } } },
  },
  test: { include: ["tests/**/*.test.ts"] },
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      injectRegister: "script",
      registerType: "prompt",
      manifest: {
        name: "PulseCore",
        short_name: "PulseCore",
        lang: "ar",
        dir: "rtl",
        start_url: "/",
        scope: "/",
        display: "standalone",
        theme_color: "#0D1B2A",
        background_color: "#0D1B2A",
        icons: [
          {
            src: "/icons/pulse-mask.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
          ...[192, 512].map((n) => ({
            src: "/icons/pulse-" + n + ".png",
            sizes: n + "x" + n,
            type: "image/png",
          })),
        ],
      },
      workbox: {
        cacheId: "pulsecore",
        importScripts: ["/push-worker.js"],
        globPatterns: ["**/*.{js,css,html,png,svg,woff,woff2,webmanifest}"],
        skipWaiting: false,
        clientsClaim: false,
        cleanupOutdatedCaches: false,
        navigateFallback: "index.html",
        navigateFallbackAllowlist: [/^\/(index\.html)?$/],
      },
    }),
  ],
});
