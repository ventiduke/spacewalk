import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative paths, so the build works in a subfolder (GitHub Pages) and inside itch.io's frame.
  base: "./",
  // viewer.html is only for `npm run dev`. The published game is index.html.
  build: { chunkSizeWarningLimit: 4000 }, // the physics engine is most of it
  // Three threads is the fastest: more of them slow each other down.
  test: { pool: "threads", maxWorkers: 3 },
});
