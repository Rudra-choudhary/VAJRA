import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  build: { license: { fileName: "third-party-notices.txt" } },
  plugins: [
    react(),
    {
      name: "vajra-license-notices",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url !== "/LICENSE.txt" && req.url !== "/LICENSE-MIT.txt") return next();
          const name = req.url.slice(1, -4);
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.end(readFileSync(new URL("../../" + name, import.meta.url)));
        });
      },
      generateBundle() {
        for (const name of ["LICENSE", "LICENSE-MIT"]) {
          this.emitFile({
            type: "asset",
            fileName: name + ".txt",
            source: readFileSync(new URL("../../" + name, import.meta.url)),
          });
        }
      },
    },
  ],
  server: {
    port: 5173,
    host: "127.0.0.1",
    proxy: {
      "/api": {
        target: process.env.VITE_API_URL || "http://127.0.0.1:3000",
        changeOrigin: true,
      },
    },
  },
});
