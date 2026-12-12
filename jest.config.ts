import type { Config } from "jest";
import nextJest from "next/jest.js";

/**
 * Jest wired through next/jest so SWC, CSS/image mocks, and next.config flags
 * match the app. Tests live in the root `__tests__/` tree:
 *
 *  - `unit/`        mirrors `src/`; fast, no network, no database.
 *  - `integration/` several modules together; database tests only run against
 *                   an explicit `*_test` database.
 *  - `smoke/`       post-deploy checks against a running URL. NOT part of the
 *                   default run; use `npm run test:smoke` (jest.smoke.config.ts).
 *
 * Async Server Components still need E2E/smoke coverage (Jest limitation).
 */
const createJestConfig = nextJest({ dir: "./" });

const shared: Config = {
  coverageProvider: "v8",
  testEnvironment: "node",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
    "^@tests/(.*)$": "<rootDir>/__tests__/$1",
    // Pure domain modules import this marker; Jest has no server bundle.
    "^server-only$": "<rootDir>/src/test/mocks/server-only.ts",
  },
  testPathIgnorePatterns: [
    "<rootDir>/node_modules/",
    "<rootDir>/.next/",
    "<rootDir>/src/generated/",
  ],
};

/** Build one named project through next/jest so both get the same transform. */
function project(displayName: string, folder: string): Promise<Config> {
  return createJestConfig({
    ...shared,
    displayName,
    testMatch: [`<rootDir>/__tests__/${folder}/**/*.test.[jt]s?(x)`],
  })() as Promise<Config>;
}

/** Unit and integration projects; coverage is measured over the domain and infra layers. */
export default async function config(): Promise<Config> {
  return {
    projects: [await project("unit", "unit"), await project("integration", "integration")],
    collectCoverageFrom: [
      "src/server/**/*.{ts,tsx}",
      "src/lib/**/*.{ts,tsx}",
      "!src/generated/**",
      "!**/*.d.ts",
    ],
  };
}
