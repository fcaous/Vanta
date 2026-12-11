import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig(({ mode }) => {
  const artifact = mode === "artifact";
  return {
    plugins: [react(), ...(artifact ? [viteSingleFile()] : [])],
    server: { port: 5173, strictPort: true },
    build: {
      target: "es2022",
      outDir: artifact ? "dist-artifact" : "dist",
      assetsInlineLimit: artifact ? 100_000_000 : 4096,
    },
  };
});
