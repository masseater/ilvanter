import { defineConfig } from "vite-plus";

export default defineConfig({
  base: "./",
  build: { target: "es2024", assetsInlineLimit: 0 },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 600_000 },
  lint: { ignorePatterns: ["dist/**"] },
  fmt: { printWidth: 140, ignorePatterns: ["*.md", "PROMPT.md"] },
});
