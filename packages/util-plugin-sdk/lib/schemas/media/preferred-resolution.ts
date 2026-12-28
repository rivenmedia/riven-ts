import { Resolution } from "@repo/util-rank-torrent-name";

import type z from "zod";

export const PreferredResolution = Resolution.exclude(["unknown"]);

export type PreferredResolution = z.infer<typeof PreferredResolution>;

export function normalizeResolution(value: string) {
  const resolution = value.toLowerCase();

  return resolution === "4k"
    ? "2160p"
    : (Resolution.safeParse(resolution).data ?? "unknown");
}
