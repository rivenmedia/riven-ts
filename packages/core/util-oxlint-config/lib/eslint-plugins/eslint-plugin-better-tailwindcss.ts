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
      rules: {
        ...betterTailwindCss.configs["recommended-error"].rules,
        "better-tailwindcss/no-unknown-classes": "off", // This is annoying to maintain with third party TW libraries such as tw-animate-css
        "better-tailwindcss/no-concatenated-classes": "off", // Some classes are added in loops (such as entry animation delays)
        "better-tailwindcss/enforce-consistent-line-wrapping": [
          "error",
          {
            strictness: "loose", // Prevents printWidth conflicts with Oxfmt
          },
        ],
      },
    },
  ],
});
