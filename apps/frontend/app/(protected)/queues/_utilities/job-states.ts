import { z } from "zod";

export const JOB_STATES = z.enum([
  "waiting",
  "prioritized",
  "waiting-children",
  "active",
  "delayed",
  "failed",
  "completed",
  "paused",
]);

export type JobState = z.infer<typeof JOB_STATES>;

export const jobStateLabels: Readonly<Record<JobState, string>> = {
  waiting: "Waiting",
  prioritized: "Prioritised",
  "waiting-children": "Awaiting children",
  active: "Active",
  delayed: "Scheduled",
  failed: "Failed",
  completed: "Completed",
  paused: "Paused",
};

export const jobStateColourClasses: Readonly<Record<JobState, string>> = {
  waiting: "bg-slate-600",
  prioritized: "bg-violet-700",
  "waiting-children": "bg-teal-700",
  active: "bg-sky-700",
  delayed: "bg-amber-700",
  failed: "bg-red-700",
  completed: "bg-emerald-700",
  paused: "bg-zinc-700",
};

/** Parses a `state` search param, falling back to `waiting`. */
export function parseJobStateParam(
  value: string | string[] | undefined,
): JobState {
  return JOB_STATES.catch("waiting").parse(value);
}
