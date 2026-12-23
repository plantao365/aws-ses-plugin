import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["server/**/*.test.ts", "web/**/*.test.{ts,tsx}"],
    // O web-sdk precisa passar pelo Vite: externo, ele carrega outra cópia do react-router.
    server: { deps: { inline: ["@plantao365/web-sdk"] } },
  },
});
