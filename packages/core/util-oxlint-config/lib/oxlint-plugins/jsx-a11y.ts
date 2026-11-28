import { defineConfig } from "oxlint";

import { reactFiles, playwrightTestFiles } from "../internal/file-types.ts";

export const oxlintPluginJsxA11yConfig = defineConfig({
  overrides: [
    {
      files: [reactFiles],
      excludeFiles: [...playwrightTestFiles],
      plugins: ["jsx-a11y"],
      rules: {},
    },
  ],
});
