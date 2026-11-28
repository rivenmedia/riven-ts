import { cn } from "cn";

import { Checkbox } from "#components/_ui/checkbox.tsx";
import { Label } from "#components/_ui/label.tsx";
import { getTypeStyle } from "#components/calendar/utilities/get-type-style.ts";

import type { MediaItemType } from "#app/_types/__generated__/graphql.ts";
import type { FilterOption } from "#components/calendar/types.d.ts";

export interface TypeFilterChipsProps {
  options: readonly FilterOption[];
  filters: Record<MediaItemType, boolean>;
  onChange: (filters: Record<MediaItemType, boolean>) => void;
}

/** Checkbox chips for showing or hiding calendar items by media type. */
export function TypeFilterChips({
  options,
  filters,
  onChange,
}: TypeFilterChipsProps) {
  return (
    <section className="flex flex-wrap items-center gap-2">
      {options.map(({ icon: Icon, id, label, type }) => {
        const isSelected = filters[type];
        const style = getTypeStyle(type);

        return (
          <Label
            key={id}
            htmlFor={id}
            className={cn(
              `
                flex cursor-pointer items-center gap-2 rounded-md border
                border-border bg-card/50 px-3 py-2 text-sm font-medium
                transition-colors
                hover:bg-accent/50
              `,
              isSelected && "border-primary/40 bg-primary/10 text-foreground",
              !isSelected && "text-muted-foreground",
            )}
          >
            <Checkbox
              id={id}
              checked={isSelected}
              className="size-4"
              onCheckedChange={(checked) => {
                onChange({
                  ...filters,
                  [type]: Boolean(checked),
                });
              }}
            />
            <Icon className={cn("size-4", style.icon)} />
            {label}
          </Label>
        );
      })}
    </section>
  );
}
