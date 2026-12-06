import { expect, it } from "vitest";

import { parse, parseFilePath } from "./parse.ts";

it("parses a Spanish Cap.NNN title as a season and episode", () => {
  const data = parse("Tulsa King [HDTV 720p][Cap.304]");

  expect(data.title).toBe("Tulsa King");
  expect(data.seasons).toStrictEqual([3]);
  expect(data.episodes).toStrictEqual([4]);
  expect(data.site).toBeUndefined();
  expect(data.type).toBe("show");
});

it("does not treat Cap.NNN as a site", () => {
  const data = parse("Dexter Resurrection [4k 2160p][Cap.101]");

  expect(data.seasons).toStrictEqual([1]);
  expect(data.episodes).toStrictEqual([1]);
  expect(data.site).toBeUndefined();
});

it("parses a Cap.NNN title from a file path", () => {
  const data = parseFilePath("/Tulsa King [HDTV 1080p][Cap.304].mkv");

  expect(data.seasons).toStrictEqual([3]);
  expect(data.episodes).toStrictEqual([4]);
  expect(data.site).toBeUndefined();
});
