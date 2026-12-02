import { isEqual } from "es-toolkit";
import { get } from "es-toolkit/compat";

import type { SettingFieldProps } from "../_components/setting-field/setting-field.tsx";
import type { SectionSubmission } from "./to-section-submission.ts";

/** A save's change to a marked setting, which the user confirms before it's saved. */
export interface Confirmation {
  /** The setting's dotted path. */
  name: string;
  title: string;
  /** The description, with `{from}` and `{to}` filled in with the old and new labels. */
  description: string;
  confirmLabel: string;
}

type LeafField = Exclude<SettingFieldProps, { type: "group" }>;

/**
 * Where a value sits in a setting's order: a number is its own position, and a
 * select's value is its option's index. Other values have no order.
 */
function getPosition(field: LeafField, value: unknown) {
  if (field.type === "select") {
    const index = field.config.options.findIndex(
      (option) => option.value === value,
    );

    return index === -1 ? undefined : index;
  }

  return typeof value === "number" ? value : undefined;
}

/** Whether a change from one value to another is in the marked direction. */
function isInDirection(
  field: LeafField,
  when: "any" | "decrease" | "increase",
  from: unknown,
  to: unknown,
) {
  if (when === "any") {
    return true;
  }

  const fromPosition = getPosition(field, from);
  const toPosition = getPosition(field, to);

  if (fromPosition === undefined || toPosition === undefined) {
    return false;
  }

  return when === "decrease"
    ? toPosition < fromPosition
    : toPosition > fromPosition;
}

/** A value's label: its option's label for a select, or the value itself. */
function getLabel(field: LeafField, value: unknown) {
  if (field.type === "select") {
    const option = field.config.options.find(
      (candidate) => candidate.value === value,
    );

    if (option) {
      return option.label;
    }
  }

  return String(value);
}

/**
 * Finds the marked settings a save changes in their marked direction, in field
 * order.
 *
 * A setting at its default may have no saved value, and an emptied setting is
 * reset, so both compare as the setting's default.
 *
 * @param fields The rendered fields, without the groups around them.
 * @param saved The section's saved values.
 * @param submitted What the save would submit.
 */
export function findConfirmations(
  fields: readonly SettingFieldProps[],
  saved: Record<string, unknown>,
  submitted: SectionSubmission,
): Confirmation[] {
  return fields.flatMap((field) => {
    if (field.type === "group" || !field.config.confirmOnChange) {
      return [];
    }

    const { name, confirmOnChange, default: defaultValue } = field.config;

    // A nullable setting set to `null` keeps it, so only `undefined` falls back
    const orDefault = (value: unknown) =>
      value === undefined ? defaultValue : value;
    const from = orDefault(get(saved, name));
    const to = submitted.reset.includes(name)
      ? defaultValue
      : orDefault(get(submitted.values, name));

    if (
      isEqual(from, to) ||
      !isInDirection(field, confirmOnChange.when, from, to)
    ) {
      return [];
    }

    return [
      {
        name,
        title: confirmOnChange.title,
        description: confirmOnChange.description
          .replaceAll("{from}", getLabel(field, from))
          .replaceAll("{to}", getLabel(field, to)),
        confirmLabel: confirmOnChange.confirmLabel,
      },
    ];
  });
}
