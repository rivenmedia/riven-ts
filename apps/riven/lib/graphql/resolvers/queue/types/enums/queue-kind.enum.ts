import { registerEnumType } from "type-graphql";

export const QueueKind = {
  FLOW: "flow",
  SANDBOXED: "sandboxed",
  PLUGIN: "plugin",
  FETCH: "fetch",
} as const;

export type QueueKind = (typeof QueueKind)[keyof typeof QueueKind];

registerEnumType(QueueKind, {
  name: "QueueKind",
  description: "What runs the jobs of a queue.",
});
