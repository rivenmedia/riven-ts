import { SettingsBooleanField } from "./_components/boolean-field.tsx";
import { SettingsCustomRankField } from "./_components/custom-rank-field.tsx";
import { SettingsNullableBooleanField } from "./_components/nullable-boolean-field.tsx";
import { SettingsNumberField } from "./_components/number-field.tsx";
import { SettingsPasswordField } from "./_components/password-field.tsx";
import { SettingsSecretField } from "./_components/secret-field.tsx";
import { SettingsSelectField } from "./_components/select-field.tsx";
import { SettingFieldError } from "./_components/setting-field-error.tsx";
import { SettingGroup } from "./_components/setting-group.tsx";
import { SettingsStringArrayField } from "./_components/string-array-field.tsx";
import { SettingsTextField } from "./_components/text-field.tsx";
import { SettingsTupleField } from "./_components/tuple-field.tsx";

import type { ConfirmOnChange } from "@repo/util-plugin-sdk/types/extend-zod-global-registry";
import type { ComponentProps, ComponentType } from "react";

/** The values of a settings form, keyed by each setting's dotted path. */
export type SettingValues = Record<string, unknown>;

export interface CommonSettingFieldProps {
  name: string;
  label: string;
  description?: string;
  locked?: boolean;
  /** Asks for confirmation before a save changes this setting in the given direction. */
  confirmOnChange?: ConfirmOnChange;
  /** The setting's schema default, which an emptied field resets it to. */
  default?: unknown;
}

const settingFieldComponents = {
  group: SettingGroup,
  text: SettingsTextField,
  password: SettingsPasswordField,
  secret: SettingsSecretField,
  number: SettingsNumberField,
  boolean: SettingsBooleanField,
  nullable_boolean: SettingsNullableBooleanField,
  select: SettingsSelectField,
  string_array: SettingsStringArrayField,
  custom_rank: SettingsCustomRankField,
  tuple: SettingsTupleField,
} as const satisfies Record<string, React.ComponentType<never>>;

type SettingsFieldType = keyof typeof settingFieldComponents;

export type SettingFieldProps = {
  [T in SettingsFieldType]: {
    type: T;
    config: ComponentProps<(typeof settingFieldComponents)[T]>;
  };
}[SettingsFieldType];

/**
 * Renders the right input for a schema-driven setting (text, secret, number,
 * boolean, select, array, rank, tuple or group).
 */
export function SettingField({
  type,
  config: { locked = false, ...config },
}: SettingFieldProps) {
  // oxlint-disable-next-line typescript/no-explicit-any
  const Component: ComponentType<any> = settingFieldComponents[type];

  return (
    <div className="space-y-3 rounded-lg border p-4">
      {locked ? (
        <fieldset disabled className="space-y-3">
          <Component {...config} />
          <p className="text-sm text-muted-foreground">
            Set by environment variable
          </p>
        </fieldset>
      ) : (
        <Component {...config} />
      )}
      {type !== "group" && <SettingFieldError name={config.name} />}
    </div>
  );
}
