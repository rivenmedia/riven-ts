import { describe, expect, it } from "vitest";
import { z } from "zod";

import { buildSettingFields } from "../build-setting-fields.ts";

describe("json schema round-trip", () => {
  it("preserves what the settings config builder needs", () => {
    const schema = z.object({
      name: z.string().meta({ title: "Name", description: "d" }),
      apiKey: z.string().meta({ secret: true }),
      port: z.int().default(3000),
      level: z.enum(["info", "debug"]).meta({
        optionLabels: { info: "Info", debug: "Debug" },
        confirmOnChange: {
          when: "decrease",
          title: "Lower the level?",
          description: "From {from} to {to}.",
          confirmLabel: "Lower it",
        },
      }),
      cooldown: z.tuple([z.int(), z.int(), z.int()]),
      // Served as `anyOf [T, { type: "null" }]`, which comes back as a union
      updateIntervalSeconds: z
        .int()
        .nonnegative()
        .nullable()
        .default(60)
        .meta({ title: "Update Interval" }),
      watchlistEnabled: z.boolean().nullable().meta({ title: "Watchlist" }),
    });

    const rebuilt = z.fromJSONSchema(z.toJSONSchema(schema, { io: "input" }));
    const built = buildSettingFields(schema);

    // Parity alone would pass if neither build copied these keys
    expect(built.get("level")?.config).toHaveProperty("confirmOnChange");
    expect(built.get("port")?.config).toHaveProperty("default", 3000);
    expect(buildSettingFields(rebuilt)).toStrictEqual(built);
  });
});
