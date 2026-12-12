import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import jsdoc from "eslint-plugin-jsdoc";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/generated/**",
    "reference/**",
    ".agents/**",
    ".claude/**",
    ".devin/**",
    ".windsurf/**",
  ]),
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      // Production TypeScript hygiene
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "warn",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/no-non-null-assertion": "warn",

      // Safer React / Next defaults
      "react/jsx-no-useless-fragment": "warn",
      "react/self-closing-comp": "warn",

      // Keep noisy logs out of production paths
      "no-console": ["warn", { allow: ["warn", "error"] }],
      "prefer-const": "error",
      eqeqeq: ["error", "smart"],

      // Comment formatting (does not require comments — see server/lib block)
      "spaced-comment": [
        "warn",
        "always",
        {
          line: { markers: ["/"], exceptions: ["-", "+"] },
          block: { markers: ["*"], exceptions: ["*"], balanced: true },
        },
      ],
    },
  },
  {
    // Domain + infra: every exported function/const needs a short JSDoc (why, not what).
    // UI components are excluded — document non-obvious intent there in prose comments.
    files: ["src/server/**/*.ts", "src/lib/**/*.ts", "src/auth.ts"],
    plugins: { jsdoc },
    settings: {
      jsdoc: {
        mode: "typescript",
      },
    },
    rules: {
      ...jsdoc.configs["flat/recommended-typescript-error"].rules,
      // We want *why* docs, not full @param/@returns boilerplate for every TS signature.
      "jsdoc/require-param": "off",
      "jsdoc/require-returns": "off",
      "jsdoc/require-param-type": "off",
      "jsdoc/require-returns-type": "off",
      "jsdoc/require-yields": "off",
      "jsdoc/check-param-names": "off",
      "jsdoc/check-tag-names": "warn",
      "jsdoc/require-jsdoc": [
        "error",
        {
          publicOnly: true,
          enableFixer: false,
          require: {
            FunctionDeclaration: true,
            MethodDefinition: false,
            ClassDeclaration: true,
            ArrowFunctionExpression: false,
            FunctionExpression: false,
          },
          contexts: [
            "ExportNamedDeclaration > FunctionDeclaration",
            "ExportNamedDeclaration > VariableDeclaration",
          ],
        },
      ],
      "jsdoc/require-description": "error",
      "jsdoc/require-description-complete-sentence": "warn",
      "jsdoc/no-blank-blocks": "error",
      "jsdoc/no-types": "off",
    },
  },
  {
    // The wall around local-intel (rule 1 of .cursor/rules/local-intel-provider-adapter.mdc): the module imports nothing
    // from the rest of the app. The allowlist is empty today; the jobs slice adds `@/server/jobs/types` here by name
    // (a glob cannot re-include a path under `@/server/**`, so it needs its own block). Relative imports that climb out
    // of the folder are caught by __tests__/unit/server/local-intel/boundary.test.ts, which resolves them exactly.
    files: ["src/server/local-intel/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/app",
                "@/app/**",
                "@/components",
                "@/components/**",
                "@/auth",
                "@/lib",
                "@/lib/**",
                "@/server/**",
              ],
              message:
                "local-intel must not import from the rest of the app. Pass what it needs in through its public interface (see the wall rules).",
            },
          ],
        },
      ],
    },
  },
  {
    // Server Actions / auth entrypoints may use non-null after env guards
    files: ["src/auth.ts", "src/lib/**/*.ts", "src/server/**/*.ts"],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },
  {
    // Jest specs are not domain exports — skip JSDoc export requirements.
    files: ["**/*.{test,spec}.{ts,tsx}", "src/test/**/*.{ts,tsx}"],
    rules: {
      "jsdoc/require-jsdoc": "off",
      "jsdoc/require-description": "off",
      "jsdoc/check-tag-names": "off",
    },
  },
]);

export default eslintConfig;
