import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Tests never reach the network: HTTP is faked with msw.
    passWithNoTests: true,
  },
});
