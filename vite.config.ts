import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// base "./" keeps asset paths relative, so the build also works from a sub-folder
// (GitHub Pages, a static host, or a zipped preview).
export default defineConfig({
  base: "./",
  plugins: [react()],
  // Konva is one ~400 kB library; splitting it would not make first load faster.
  build: { chunkSizeWarningLimit: 800 },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
