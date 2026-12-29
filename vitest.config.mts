import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, ".") } },
  esbuild: { jsx: "automatic" }, // rendu des composants dans les tests (react-dom/server)
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
