import { expect, it } from "vitest";

import { PathInfo } from "./path-info.schema.ts";

const show = "/shows/Some Show (1999) {tvdb-1}";

it.for([
  [show, "show-seasons", undefined],
  [`${show}/Season 01`, "season-episodes", 1],
  [`${show}/Season 00`, "season-episodes", 0],
  [`${show}/Season 01/Some Show - s01e02.mkv`, "single-episode", 1],
  [`${show}/Season 00/Some Show - s00e64.mkv`, "single-episode", 0],
] as const)("parses %s as %s", ([path, pathType, season]) => {
  const info = PathInfo.parse(path);

  expect(info.pathType).toBe(pathType);
  expect(info.season).toBe(season);
});
