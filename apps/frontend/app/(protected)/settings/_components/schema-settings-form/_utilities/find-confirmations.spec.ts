import { expect, it } from "vitest";

import { findConfirmations } from "./find-confirmations.ts";

import type { SettingFieldProps } from "../_components/setting-field/setting-field.tsx";
import type { ConfirmOnChange } from "@repo/util-plugin-sdk/types/extend-zod-global-registry";

const retentionConfirmation = {
  title: "Delete older job metrics?",
  description:
    "Lowering job metrics retention from {from} to {to} deletes metrics older than {to} once Riven restarts and the next job finishes. The throughput charts lose that history. You can't undo this.",
  confirmLabel: "Lower retention",
} as const;

const createRetentionField = (): SettingFieldProps => ({
  type: "select",
  config: {
    name: "queues.metricsRetention",
    label: "Job metrics retention",
    default: "TWO_WEEKS",
    confirmOnChange: { when: "decrease", ...retentionConfirmation },
    options: [
      { value: "ONE_HOUR", label: "1 hour" },
      { value: "ONE_WEEK", label: "1 week" },
      { value: "TWO_WEEKS", label: "2 weeks" },
      { value: "ONE_MONTH", label: "8 weeks" },
    ],
  },
});

const createNumberField = (
  name: string,
  when: ConfirmOnChange["when"],
): SettingFieldProps => ({
  type: "number",
  config: {
    name,
    label: name,
    step: 1,
    confirmOnChange: {
      when,
      title: `Change ${name}?`,
      description: `From {from} to {to}.`,
      confirmLabel: "Change it",
    },
  },
});

const retention = (value: string) => ({ queues: { metricsRetention: value } });

it("asks when a value is lowered", () => {
  expect(
    findConfirmations([createRetentionField()], retention("TWO_WEEKS"), {
      values: retention("ONE_WEEK"),
      reset: [],
    }),
  ).toStrictEqual([
    {
      name: "queues.metricsRetention",
      ...retentionConfirmation,
      description:
        "Lowering job metrics retention from 2 weeks to 1 week deletes metrics older than 1 week once Riven restarts and the next job finishes. The throughput charts lose that history. You can't undo this.",
    },
  ]);
});

it("doesn't ask when a value is raised", () => {
  expect(
    findConfirmations([createRetentionField()], retention("ONE_WEEK"), {
      values: retention("ONE_MONTH"),
      reset: [],
    }),
  ).toStrictEqual([]);
});

it("doesn't ask when the field is unchanged", () => {
  expect(
    findConfirmations([createRetentionField()], retention("ONE_WEEK"), {
      values: retention("ONE_WEEK"),
      reset: [],
    }),
  ).toStrictEqual([]);
});

it("compares an emptied field as its default", () => {
  const confirmations = findConfirmations(
    [createRetentionField()],
    retention("ONE_MONTH"),
    { values: { queues: {} }, reset: ["queues.metricsRetention"] },
  );

  expect(confirmations).toHaveLength(1);
  expect(confirmations[0]?.description).toContain(
    "from 8 weeks to 2 weeks deletes metrics older than 2 weeks",
  );
});

it("asks when lowering a field still at its default", () => {
  const confirmations = findConfirmations(
    [createRetentionField()],
    { queues: {} },
    { values: retention("ONE_HOUR"), reset: [] },
  );

  expect(confirmations).toHaveLength(1);
  expect(confirmations[0]?.description).toContain(
    "from 2 weeks to 1 hour deletes metrics older than 1 hour",
  );
});

it("matches increase and any", () => {
  const fields = [
    createNumberField("limits.raised", "increase"),
    createNumberField("limits.lowered", "increase"),
    createNumberField("limits.anyRaised", "any"),
    createNumberField("limits.anyLowered", "any"),
  ];

  const confirmations = findConfirmations(
    fields,
    { limits: { raised: 5, lowered: 5, anyRaised: 5, anyLowered: 5 } },
    {
      values: {
        limits: { raised: 10, lowered: 2, anyRaised: 10, anyLowered: 2 },
      },
      reset: [],
    },
  );

  expect(confirmations).toStrictEqual([
    {
      name: "limits.raised",
      title: "Change limits.raised?",
      description: "From 5 to 10.",
      confirmLabel: "Change it",
    },
    {
      name: "limits.anyRaised",
      title: "Change limits.anyRaised?",
      description: "From 5 to 10.",
      confirmLabel: "Change it",
    },
    {
      name: "limits.anyLowered",
      title: "Change limits.anyLowered?",
      description: "From 5 to 2.",
      confirmLabel: "Change it",
    },
  ]);
});

it("lists every marked field the save changes", () => {
  const fields = [
    createRetentionField(),
    { type: "text", config: { name: "queues.label", label: "Label" } },
    createNumberField("queues.concurrency", "decrease"),
  ] satisfies SettingFieldProps[];

  const confirmations = findConfirmations(
    fields,
    { queues: { metricsRetention: "TWO_WEEKS", label: "a", concurrency: 4 } },
    {
      values: {
        queues: { metricsRetention: "ONE_HOUR", label: "b", concurrency: 2 },
      },
      reset: [],
    },
  );

  expect(confirmations.map(({ name }) => name)).toStrictEqual([
    "queues.metricsRetention",
    "queues.concurrency",
  ]);
});

it("doesn't ask when an emptied field's default is higher", () => {
  expect(
    findConfirmations([createRetentionField()], retention("ONE_WEEK"), {
      values: { queues: {} },
      reset: ["queues.metricsRetention"],
    }),
  ).toStrictEqual([]);
});

it("compares a field missing from both values as its default", () => {
  const anyField = createNumberField("queues.concurrency", "any");

  expect.assert(anyField.type === "number");

  anyField.config.default = 4;

  expect(
    findConfirmations(
      [createRetentionField(), anyField],
      retention("TWO_WEEKS"),
      { values: retention("ONE_MONTH"), reset: [] },
    ),
  ).toStrictEqual([]);
});
