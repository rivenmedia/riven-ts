import { cn } from "cn";
import { Controller, useFormContext, useWatch } from "react-hook-form";

import { Checkbox } from "#components/_ui/checkbox.tsx";
import { Field, FieldGroup, FieldLabel } from "#components/_ui/field.tsx";

import type {
  IndexerEpisode,
  IndexerSeason,
} from "#app/_types/__generated__/graphql.ts";
import type { RequestItemFormValues } from "../_schemas/request-item.form-schema";
import type { HTMLAttributes } from "react";

interface SeasonSelectorProps extends Pick<
  HTMLAttributes<HTMLDivElement>,
  "className"
> {
  seasons: (Pick<IndexerSeason, "id" | "number"> & {
    episodes: Pick<IndexerEpisode, "id" | "number">[];
  })[];
  requestedSeasons: Set<number>;
}

export function SeasonSelector({
  className,
  seasons,
  requestedSeasons,
}: SeasonSelectorProps) {
  const {
    setValue,
    control,
    formState: { errors },
  } = useFormContext<RequestItemFormValues>();
  const { requestedSeasons: selectedSeasonNumbers = {} } = useWatch({
    control,
  });

  const requestableSeasons = seasons.filter(
    ({ number }) => !requestedSeasons.has(number),
  );
  const hasSelection = requestableSeasons.some(
    ({ number }) => selectedSeasonNumbers[number],
  );

  return (
    <div
      className={cn(
        className,
        "flex max-h-60 w-full flex-col gap-0.5 overflow-y-auto",
      )}
    >
      {errors.requestedSeasons && (
        <p role="alert" className="text-sm text-destructive">
          Select at least one season.
        </p>
      )}
      <div className="flex items-center justify-end">
        <button
          type="button"
          className="
            text-xs text-zinc-400 transition
            hover:text-zinc-200
            disabled:cursor-not-allowed disabled:opacity-50
          "
          onClick={() => {
            for (const season of requestableSeasons) {
              setValue(
                `requestedSeasons.${season.number.toString()}`,
                !hasSelection,
                {
                  shouldDirty: true,
                  shouldValidate: true,
                },
              );
            }
          }}
          disabled={requestableSeasons.length === 0}
        >
          {hasSelection ? "Deselect all" : "Select all"}
        </button>
      </div>
      {seasons.map(({ id, number, episodes }) => {
        const isPreviouslyRequested = requestedSeasons.has(number);

        function renderContent() {
          if (isPreviouslyRequested) {
            return (
              <span className="text-xs font-normal opacity-70">Requested</span>
            );
          }

          // if (season.completedCount < season.episodes.length) {
          //   return (
          //     <span className="text-muted-foreground text-xs font-normal opacity-70">
          //       {season.completedCount}/{season.episodeCount} eps
          //     </span>
          //   );
          // }

          return (
            <span className="text-xs font-normal text-muted-foreground opacity-70">
              {episodes.length} eps
            </span>
          );
        }

        const name = `requestedSeasons.${number.toString()}` as const;

        return (
          <FieldGroup key={id}>
            <Field orientation="horizontal">
              <Controller
                name={name}
                control={control}
                disabled={isPreviouslyRequested}
                render={({ field }) => (
                  <>
                    <Checkbox
                      {...field}
                      id={name}
                      checked={isPreviouslyRequested || field.value === true}
                      onCheckedChange={(checked) => {
                        field.onChange(checked === true);
                      }}
                      value="1"
                    />
                    <FieldLabel htmlFor={name}>
                      <span>Season {number}</span>
                    </FieldLabel>
                  </>
                )}
              />
              {renderContent()}
            </Field>
          </FieldGroup>
        );
      })}
    </div>
  );
}
