// oxlint-disable-next-line import/no-unassigned-import
import "zod";

/**
 * Asks the user to confirm a save that changes a setting in the given direction.
 */
export interface ConfirmOnChange {
  /**
   * Which change needs confirming. Numbers compare by value, and enum values
   * compare by their order in the schema, so `decrease` means a smaller number
   * or an earlier enum value, and `increase` a larger number or a later one.
   */
  when: "any" | "decrease" | "increase";

  /** The confirmation dialog's title. */
  title: string;

  /**
   * The confirmation dialog's description. `{from}` becomes the saved value's
   * label and `{to}` the new value's label, using `optionLabels` when set.
   */
  description: string;

  /** The label of the button that confirms the save. */
  confirmLabel: string;
}

declare module "zod" {
  interface GlobalMeta {
    /**
     * If true, the field will be rendered as a password field in the frontend settings
     */
    secret?: boolean;

    /**
     * Labels for an enum's values, keyed by value. The frontend settings select
     * shows these, and falls back to the value itself when one is missing.
     */
    optionLabels?: Record<string, string>;

    /**
     * If set, the frontend settings form asks for confirmation before saving a
     * change to this field in the given direction.
     */
    confirmOnChange?: ConfirmOnChange;
  }
}
