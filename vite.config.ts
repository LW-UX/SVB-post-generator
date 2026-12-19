import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { styleKitGuide } from "./style-kit/vite-plugin";
export default defineConfig({
  base: "./",
  plugins: [react(), styleKitGuide()],
  build: {
    outDir: "pages-dist",
    emptyOutDir: true,
    cssMinify: false,
    assetsInlineLimit: (path) => path.includes("/src/assets/opponents/") ? false : undefined,
  },
});
