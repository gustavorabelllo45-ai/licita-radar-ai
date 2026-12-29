import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { globalSetup: "tests/setup.ts", fileParallelism: false, testTimeout: 20_000, hookTimeout: 60_000, include: ["tests/**/*.test.ts"] },
});
