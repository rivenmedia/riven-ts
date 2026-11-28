import betterTailwindCss from "eslint-plugin-better-tailwindcss";
import { defineConfig } from "oxlint";

import { reactFiles } from "../internal/file-types.ts";

export const eslintPluginEslintPluginBetterTailwindcssConfig = defineConfig({
  overrides: [
    {
      files: [reactFiles],
      jsPlugins: [
        {
          name: "better-tailwindcss",
          specifier: import.meta.resolve("eslint-plugin-better-tailwindcss"),
        },
      ],
      rules: betterTailwindCss.configs["recommended-error"].rules,
    },
  ],
});
