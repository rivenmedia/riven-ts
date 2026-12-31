import { expect, it } from "vitest";

import { describeStream } from "./describe-stream.ts";

it("describes a stream's resolution, quality, codec and audio", () => {
  expect(
    describeStream({
      rawTitle: "Movie.2024.2160p.BluRay.REMUX.HEVC.DV.TrueHD.Atmos.7.1",
      resolution: "2160p",
      quality: "BluRay REMUX",
      remux: true,
      codec: "hevc",
      bitDepth: "10bit",
      hdr: ["DV"],
      audio: ["TrueHD", "Atmos"],
      channels: ["7.1"],
      seasons: [],
      episodes: [],
      languages: [],
      size: "58.2 GB",
    }),
  ).toStrictEqual([
    "2160p",
    "BluRay REMUX",
    "REMUX",
    "HEVC",
    "10bit",
    "DV",
    "TrueHD",
    "Atmos",
    "7.1",
    "58.2 GB",
  ]);
});

it("leaves out an unknown resolution", () => {
  expect(describeStream({ resolution: "unknown", codec: "avc" })).toStrictEqual(
    ["AVC"],
  );
});

it.for([
  { seasons: [2], expected: ["Season 2"] },
  { seasons: [1, 2, 3], expected: ["Seasons 1–3"] },
  { seasons: [1, 3], expected: ["Seasons 1, 3"] },
])("describes the seasons $seasons", ({ seasons, expected }) => {
  expect(describeStream({ seasons })).toStrictEqual(expected);
});

it("describes the episodes and languages", () => {
  expect(
    describeStream({ episodes: [1, 2, 3, 4], languages: ["en", "de"] }),
  ).toStrictEqual(["Episodes 1–4", "EN", "DE"]);
});

it("ignores a part with an unexpected value", () => {
  expect(
    describeStream({ resolution: "1080p", languages: "en" }),
  ).toStrictEqual(["1080p"]);
});
