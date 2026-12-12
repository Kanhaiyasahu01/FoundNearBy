import type { Config } from "jest";
import nextJest from "next/jest.js";

/**
 * Post-deployment smoke suite. Kept out of the default `npm test` so it can
 * never run against "nothing"; `npm run test:smoke` selects this file, and the
 * global setup fails loudly when `SMOKE_BASE_URL` is missing.
 */
const createJestConfig = nextJest({ dir: "./" });

const config: Config = {
  displayName: "smoke",
  testEnvironment: "node",
  globalSetup: "<rootDir>/__tests__/smoke/global-setup.ts",
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
    "^@tests/(.*)$": "<rootDir>/__tests__/$1",
  },
  testMatch: ["<rootDir>/__tests__/smoke/**/*.test.[jt]s?(x)"],
  // A deployed app may be cold; each check still has its own tighter budget.
  testTimeout: 30_000,
};

export default createJestConfig(config);
