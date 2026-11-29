import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Server code must reach the network only through the egress guard (src/lib/egress.ts),
  // so every outbound request is policy-checked and recorded in the ledger.
  {
    files: ["src/lib/**/*.ts", "src/app/api/**/*.ts", "src/instrumentation.ts"],
    ignores: ["src/lib/egress.ts"],
    rules: {
      "no-restricted-globals": ["error", { name: "fetch", message: "Use guardedFetch from src/lib/egress.ts so the request is checked and recorded." }],
      "no-restricted-imports": ["error", { paths: ["node:http", "node:https", "http", "https", "node:net", "net", "undici"].map(name => ({ name, message: "Outbound network access must go through src/lib/egress.ts." })) }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
