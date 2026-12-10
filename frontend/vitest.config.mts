import { defineConfig } from "vitest/config";

export default defineConfig({
  // Resolves the "@/" alias the same way Next.js does.
  resolve: { tsconfigPaths: true },
  test: {
    // Component tests opt into a DOM with a "@vitest-environment" comment.
    environment: "node",
    include: ["**/*.test.{ts,tsx}"],
    exclude: ["node_modules/**", ".next/**"],
    // Undo vi.fn/vi.spyOn, vi.stubGlobal and vi.stubEnv after each test.
    restoreMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
  },
});
