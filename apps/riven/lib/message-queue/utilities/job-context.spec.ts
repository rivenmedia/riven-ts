import { randomUUID } from "node:crypto";
import { expect } from "vitest";

import { it } from "#__tests__/test-context.ts";
import { flow } from "#message-queue/flows/producer.ts";

import { contextOf, withJobContext } from "./job-context.ts";

import type { FlowJob } from "bullmq";

it("keeps rivenContext through Redis", async ({ mockQueue }) => {
  const rivenContext = { mediaItemId: randomUUID() };

  const job = await mockQueue.add("job", {}, { rivenContext });

  expect.assert(job.id);

  const storedJob = await mockQueue.getJob(job.id);

  expect(storedJob?.opts.rivenContext).toStrictEqual(rivenContext);
});

it("keeps rivenContext on flow children", async ({ mockQueue }) => {
  const rivenContext = { mediaItemId: randomUUID() };

  const { children } = await flow.add({
    name: "parent",
    queueName: mockQueue.name,
    data: {},
    children: [
      {
        name: "child",
        queueName: mockQueue.name,
        data: {},
        opts: { rivenContext },
      },
    ],
  });

  const childId = children?.[0]?.job.id;

  expect.assert(childId);

  const storedChild = await mockQueue.getJob(childId);

  expect(storedChild?.opts.rivenContext).toStrictEqual(rivenContext);
});

it("sets the context on the root and on a grandchild", () => {
  const context = { mediaItemId: randomUUID() };

  const root: FlowJob = {
    name: "root",
    queueName: "root-queue",
    children: [
      {
        name: "child",
        queueName: "child-queue",
        children: [{ name: "grandchild", queueName: "grandchild-queue" }],
      },
    ],
  };

  const node = withJobContext(root, context);

  expect(node.opts?.rivenContext).toStrictEqual(context);
  expect(node.children?.[0]?.children?.[0]?.opts?.rivenContext).toStrictEqual(
    context,
  );
});

it("keeps the context of a child that already has one", () => {
  const context = { mediaItemId: randomUUID() };
  const childContext = { mediaItemId: randomUUID() };

  const root: FlowJob = {
    name: "root",
    queueName: "root-queue",
    children: [
      {
        name: "child",
        queueName: "child-queue",
        opts: { rivenContext: childContext },
      },
    ],
  };

  const node = withJobContext(root, context);

  expect(node.children?.[0]?.opts?.rivenContext).toStrictEqual(childContext);
});

it("returns an empty context when the job has none", () => {
  expect(contextOf({ opts: {} })).toStrictEqual({});
});

it("returns an empty context when the job's context is invalid", () => {
  expect(
    contextOf({
      // @ts-expect-error - testing an invalid media item ID
      opts: { rivenContext: { mediaItemId: "bad" } },
    }),
  ).toStrictEqual({});
});
