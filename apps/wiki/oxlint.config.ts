import { baseOxlintConfig } from "@repo/core-util-oxlint-config";

import path from "node:path";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [baseOxlintConfig],
  ignorePatterns: [".source/", "scripts/"],
  settings: {
    "better-tailwindcss": {
      cwd: import.meta.dirname,
      entryPoint: path.join(import.meta.dirname, "app/global.css"),
    },
  },
  overrides: [
    {
      files: ["components/docker-compose-generator.tsx"],
      plugins: ["import"],
      rules: {
        "import/no-default-export": "off",
      },
    },
    {
      files: ["app/**/{page,layout}.tsx", "app/{manifest,sitemap}.ts"],
      plugins: ["import"],
      rules: {
        "import/no-default-export": "off",
        "import/prefer-default-export": "error",
      },
    },
  ],
});
