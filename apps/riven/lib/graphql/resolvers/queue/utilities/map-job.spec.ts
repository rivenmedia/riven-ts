import { expect, it } from "vitest";

import { mapJob, toJobJson } from "./map-job.ts";

import type { Job, JobsOptions } from "bullmq";

const createJob = (overrides: Partial<Record<keyof Job, unknown>> = {}) =>
  ({
    id: "1",
    name: "job",
    queueName: "process-media-item",
    timestamp: 1000,
    delay: 0,
    attemptsMade: 0,
    progress: 0,
    opts: {},
    ...overrides,
  }) as unknown as Job;

it("says a delayed job that has been attempted is backing off", () => {
  expect(
    mapJob(createJob({ attemptsMade: 1, delay: 500 }), "delayed").delayReason,
  ).toBe("retry-backoff");
});

it("says a delayed job that has not been attempted is scheduled", () => {
  expect(
    mapJob(createJob({ attemptsMade: 0, delay: 500 }), "delayed").delayReason,
  ).toBe("scheduled");
});

it("runs a delayed job at its timestamp plus its delay", () => {
  expect(
    mapJob(createJob({ timestamp: 1000, delay: 500 }), "delayed").runAt,
  ).toStrictEqual(new Date(1500));
});

it("runs a delayed job when the delayed set says it runs", () => {
  expect(
    mapJob(createJob({ timestamp: 1000, delay: 500 }), "delayed", {
      delayedUntil: 9000,
    }).runAt,
  ).toStrictEqual(new Date(9000));
});

it.for([
  { progress: 0, expected: undefined },
  { progress: 40, expected: 40 },
  { progress: { step: 1 }, expected: undefined },
])("maps a progress of $progress to $expected", ({ progress, expected }) => {
  expect(mapJob(createJob({ progress }), "active").progress).toBe(expected);
});

it("allows one attempt when no attempts are set", () => {
  expect(mapJob(createJob(), "waiting").maxAttempts).toBe(1);
});

it("allows one attempt when attempts is BullMQ's default of 0", () => {
  expect(
    mapJob(createJob({ opts: { attempts: 0 } }), "waiting").maxAttempts,
  ).toBe(1);
});

it("uses the attempts option as the maximum attempts", () => {
  expect(
    mapJob(createJob({ opts: { attempts: 3 } }), "waiting").maxAttempts,
  ).toBe(3);
});

it("names the parent's queue without the key prefix", () => {
  expect(
    mapJob(
      createJob({ parent: { id: "9", queueKey: "bull:process-media-item" } }),
      "waiting",
    ).parent,
  ).toStrictEqual({ id: "9", queueName: "process-media-item" });
});

it.for([
  "ignoreDependencyOnFailure",
  "continueParentOnFailure",
  "removeDependencyOnFailure",
] as const satisfies (keyof JobsOptions)[])(
  "says the parent ignores the failure of a failed job with %s",
  (flag) => {
    expect(
      mapJob(createJob({ opts: { [flag]: true } }), "failed")
        .failureIgnoredByParent,
    ).toBe(true);
  },
);

it("says the parent does not ignore a failure without a flag", () => {
  expect(mapJob(createJob(), "failed").failureIgnoredByParent).toBe(false);
});

it("says the parent does not ignore the failure of a job that did not fail", () => {
  expect(
    mapJob(createJob({ opts: { ignoreDependencyOnFailure: true } }), "active")
      .failureIgnoredByParent,
  ).toBe(false);
});

it("truncates JSON over 100 KB", () => {
  const { text, truncated } = toJobJson("a".repeat(200 * 1024));

  expect(truncated).toBe(true);
  expect(Buffer.byteLength(text)).toBeLessThanOrEqual(102_400);
});

it("truncates JSON on a character boundary", () => {
  const { text } = toJobJson("é".repeat(100 * 1024));

  expect(Buffer.byteLength(text)).toBeLessThanOrEqual(102_400);
  expect(text).not.toContain("�");
});

it("formats JSON with two-space indentation", () => {
  expect(toJobJson({ a: 1 })).toStrictEqual({
    text: '{\n  "a": 1\n}',
    truncated: false,
  });
});
