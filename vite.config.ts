import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

// `npm run ipad` sets SDS_LAN: listen on the Wi-Fi too, over https with the cert from scripts/lan-cert.sh,
// so a tablet on the same network can open it and use its mic. Otherwise only this Mac can reach it.
const lan = process.env.SDS_LAN === "1";
const https = lan ? { key: readFileSync(".cert/key.pem"), cert: readFileSync(".cert/cert.pem") } : undefined;

// Dev: Vite on 5273, API and the live socket proxied to the server on 5274.
export default defineConfig({
  root: "web",
  // The GitHub Pages build sets SDS_BASE to /system-design-simulator/.
  base: process.env.SDS_BASE ?? "/",
  plugins: [react()],
  resolve: { alias: { "@sim": new URL("./src/sim", import.meta.url).pathname } },
  build: { outDir: "dist", emptyOutDir: true },
  server: { port: 5273, host: lan, https, proxy: { "/api": { target: "http://127.0.0.1:5274", ws: true } } },
});
