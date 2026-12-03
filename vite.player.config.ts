import { defineConfig } from "vite";

// Construye el reproductor ligero (sin React) para meterlo en Foundly o en cualquier web.
export default defineConfig({
  build: {
    outDir: "dist-player",
    emptyOutDir: true,
    lib: {
      entry: "src/player/index.ts",
      name: "FoundlyPlayer",
      formats: ["es", "umd"],
      fileName: (format) => `foundly-player.${format === "es" ? "js" : "umd.cjs"}`,
    },
  },
});
