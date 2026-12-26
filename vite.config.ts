import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "src/client",
  plugins: [react()],
  build: { outDir: "../../dist/client", emptyOutDir: true },
  // `npx vite` serves the interface while developing, against a server started with `npm start`.
  server: { proxy: { "/api": "http://localhost:3000" } },
});
