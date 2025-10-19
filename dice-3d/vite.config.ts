import { defineConfig } from "vite";

// Change base to "/<repo-name>/" when deploying to GitHub Pages
export default defineConfig({
  base: "/dice-3d/",
  // Removed GLSL plugin to avoid dev transforming TS to raw string when '@rollup/pluginutils' is missing.
  plugins: [],
  server: { open: true },
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          "three-stdlib": ["three-stdlib"],
          cannon: ["cannon-es"],
        },
      },
    },
  },
});
