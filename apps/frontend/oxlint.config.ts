import { baseOxlintConfig } from "@repo/core-util-oxlint-config";

import path from "node:path";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [baseOxlintConfig],
  settings: {
    "better-tailwindcss": {
      // Absolute, as editors run the language server from the repo root
      cwd: import.meta.dirname,
      entryPoint: path.join(import.meta.dirname, "lib/styles/globals.css"),
    },
  },
  ignorePatterns: ["components/_ui", "!app/**/logs/**/*.{ts,tsx}"],
  overrides: [
    {
      files: ["components/_ui/**/*.tsx"],
      plugins: ["react", "typescript"],
      rules: {
        "typescript/promise-function-async": "allow",
      },
    },
    {
      files: [".storybook/main.ts", ".storybook/preview.tsx"],
      plugins: ["import"],
      rules: {
        "import/no-default-export": "off",
      },
    },
    {
      // The Playwright fixtures' helpers are unit tested with Vitest, rather than run by Playwright
      files: ["playwright/**/*.spec.ts"],
      rules: {
        "playwright/no-standalone-expect": "off",
      },
    },
    {
      files: ["*.tsx"],
      plugins: ["react"],
      rules: {
        "react/no-unknown-property": ["deny", { ignore: ["jsx", "global"] }], // Allow jsx/global attributes https://nextjs.org/blog/styling-next-with-styled-jsx
      },
    },
  ],
});
