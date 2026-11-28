"use client";

import {
  MovieContentRating,
  ShowContentRating,
} from "@repo/util-plugin-sdk/dto/enums/content-ratings.enum";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowUpDownIcon, FilterIcon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";

import { Badge } from "#components/_ui/badge.tsx";
import { Button } from "#components/_ui/button.tsx";
import { Label } from "#components/_ui/label.tsx";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "#components/_ui/popover.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#components/_ui/select.tsx";
import { Separator } from "#components/_ui/separator.tsx";
import { Slider } from "#components/_ui/slider.tsx";
import { DatePicker } from "#components/date-picker/date-picker.tsx";
import { SelectablePill } from "#components/selectable-pill/selectable-pill.tsx";

import {
  LANGUAGE_OPTIONS,
  MOVIE_GENRES,
  SORT_OPTIONS,
  TV_GENRES,
} from "./constants.ts";
import { TrendingListFiltersFormSchema } from "./trending-list-filters.form-schema.ts";

import type { SortOptionValue } from "./constants.ts";
import type { TrendingListFiltersFormValues } from "./trending-list-filters.form-schema.ts";
import type { MediaItemType } from "@repo/util-plugin-sdk/dto/enums/media-item-type.enum";

export interface TrendingListFiltersProps {
  hasActiveFilters: boolean;
  onClear: () => void;
  onApply: (data: TrendingListFiltersFormValues) => void;
  onSortChange: (value: SortOptionValue) => void;
  mediaType: Extract<MediaItemType, "movie" | "show">;
}

/**
 * Filter sheet for trending lists with sort, genre and content-rating options
 * for movies or shows.
 */
export function TrendingListFilters({
  hasActiveFilters,
  onClear,
  onApply,
  onSortChange,
  mediaType,
}: TrendingListFiltersProps) {
  const [isOpen, setIsOpen] = useState(false);

  const sortOptions = useMemo(
    () =>
      SORT_OPTIONS.filter(({ allowedFor }) =>
        (allowedFor as readonly string[]).includes(mediaType),
      ),
    [mediaType],
  );

  const availableGenres = new Set(
    (mediaType === "movie" ? MOVIE_GENRES : TV_GENRES).entries(),
  )
    .values()
    .toArray();

  const availableContentRatings = new Set(
    (mediaType === "movie"
      ? MovieContentRating.exclude(["unknown"])
      : ShowContentRating.exclude(["unknown"])
    ).options,
  )
    .values()
    .toArray();

  const form = useForm({
    resolver: zodResolver(TrendingListFiltersFormSchema),
    shouldUseNativeValidation: true,
    progressive: true,
    defaultValues: {
      releaseDateFrom: "",
      releaseDateTo: "",
      contentRatings: Object.fromEntries(
        availableContentRatings.map((rating) => [rating, false]),
      ),
      genres: Object.fromEntries(
        availableGenres.values().map(([, id]) => [id, false]),
      ),
      language: "",
      runtime: [0, 400] as const,
      voteAverage: [0, 10] as const,
      voteCount: [0, 1000] as const,
    },
  });

  const [runtime, voteAverage, voteCount] = form.watch([
    "runtime",
    "voteAverage",
    "voteCount",
  ]);

  const handleSubmit = form.handleSubmit((data) => {
    onApply(data);
    setIsOpen(false);
  });

  function createRangeValueUpdater(
    fieldName: keyof TrendingListFiltersFormValues,
  ) {
    return function updateRangeValue(value: number[]) {
      const [lowerBound, upperBound] = value;

      if (lowerBound == null || upperBound == null) {
        return;
      }

      form.setValue(fieldName, [lowerBound, upperBound], { shouldDirty: true });
    };
  }

  function calculateTotalAppliedFilters() {
    const { dirtyFields } = form.formState;

    const groups: [...(keyof TrendingListFiltersFormValues)[]][] = [
      ["runtime"],
      ["voteAverage"],
      ["voteCount"],
      ["releaseDateFrom", "releaseDateTo"],
      ["genres"],
      ["language"],
      ["contentRatings"],
    ];

    let totalAppliedFilters = 0;

    for (const group of groups) {
      const isGroupDirty = group.some((field) => dirtyFields[field]);

      if (isGroupDirty) {
        totalAppliedFilters += 1;
      }
    }

    return totalAppliedFilters;
  }

  return (
    <div className="flex items-center gap-2">
      <Select
        defaultValue={sortOptions[0]?.value ?? ""}
        onValueChange={onSortChange}
      >
        <SelectTrigger className="h-9 w-45 gap-2">
          <ArrowUpDownIcon className="size-4 text-muted-foreground" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          className="
            rounded-2xl border-none bg-popover shadow-2xl shadow-black/50
          "
        >
          {sortOptions.map((option) => (
            <SelectItem value={option.value} key={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="mx-2 h-6 w-px bg-border" />
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="gap-2" type="button">
            <FilterIcon className="size-4" />
            Filters
            {form.formState.isDirty && (
              <Badge variant="secondary" className="px-1.5 py-0 text-xs">
                {calculateTotalAppliedFilters()}
              </Badge>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="
            max-h-[80vh] w-96 overflow-y-auto rounded-2xl border-none bg-popover
            shadow-2xl shadow-black/50
          "
          align="end"
          aria-label="Filters"
        >
          <FormProvider {...form}>
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                void handleSubmit(event);
              }}
            >
              <div className="flex items-center justify-between">
                <h4 className="font-semibold">Filters</h4>
                {form.formState.isDirty && (
                  <Button
                    variant="ghost"
                    size="sm"
                    type="reset"
                    className="h-7 px-2 text-xs"
                  >
                    Clear all
                  </Button>
                )}
              </div>

              <Separator />

              {/* <!-- Release Date --> */}
              <div className="space-y-2">
                <span className="text-sm font-medium">Release Date</span>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>
                      <div>
                        <p className="text-xs text-muted-foreground">From</p>
                        <DatePicker
                          aria-label="Release Date From"
                          name="releaseDateFrom"
                          placeholder="Pick a date"
                        />
                      </div>
                    </Label>
                  </div>
                  <div className="space-y-1">
                    <Label>
                      <div>
                        <p className="text-xs text-muted-foreground">To</p>
                        <DatePicker
                          aria-label="Release Date To"
                          name="releaseDateTo"
                          placeholder="Pick a date"
                        />
                      </div>
                    </Label>
                  </div>
                </div>
              </div>

              <Separator />

              {/* <!-- Genres --> */}
              <div className="space-y-2">
                <span className="text-sm font-medium">Genres</span>
                <div className="flex flex-wrap gap-1">
                  {availableGenres.map(([name, id]) => (
                    <SelectablePill
                      key={id}
                      value={id}
                      label={name}
                      name="genres"
                    />
                  ))}
                </div>
              </div>

              <Separator />

              {/* <!-- Language --> */}
              <Label className="space-y-2">
                <div>
                  <span className="text-sm font-medium">Language</span>
                  <Select
                    {...form.register("language")}
                    onValueChange={(value) => {
                      form.setValue("language", value, { shouldDirty: true });
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="All Languages" />
                    </SelectTrigger>
                    <SelectContent
                      className="
                        rounded-2xl border-none bg-popover shadow-2xl
                        shadow-black/50
                      "
                    >
                      {LANGUAGE_OPTIONS.map((lang) => (
                        <SelectItem
                          key={lang.value}
                          value={lang.value}
                          className="text-xs"
                        >
                          {lang.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </Label>

              {/* <!-- Content Rating (Movies only) --> */}
              <Separator />
              <div className="space-y-2">
                <span className="text-sm font-medium">Content Rating</span>
                <div className="flex flex-wrap gap-1">
                  {availableContentRatings.map((rating) => (
                    <SelectablePill
                      key={rating}
                      value={rating}
                      label={rating.toUpperCase()}
                      name="contentRatings"
                    />
                  ))}
                </div>
              </div>

              <Separator />

              {/* <!-- Runtime --> */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Runtime</span>
                  <span className="text-xs text-muted-foreground">
                    {runtime.join("-")} min
                  </span>
                </div>
                <Slider
                  {...form.register("runtime")}
                  aria-label="Runtime"
                  defaultValue={runtime}
                  min={0}
                  max={400}
                  step={10}
                  onValueChange={createRangeValueUpdater("runtime")}
                />
              </div>

              <Separator />

              {/* <!-- User Score --> */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">User Score</span>
                  <span className="text-xs text-muted-foreground">
                    {voteAverage.join("-")}
                  </span>
                </div>
                <Slider
                  {...form.register("voteAverage")}
                  aria-label="Vote average"
                  defaultValue={voteAverage}
                  min={0}
                  max={10}
                  step={0.5}
                  onValueChange={createRangeValueUpdater("voteAverage")}
                />
              </div>

              <Separator />

              {/* <!-- Vote Count --> */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Vote Count</span>
                  <span className="text-xs text-muted-foreground">
                    {voteCount.join("-")}
                  </span>
                </div>
                <Slider
                  {...form.register("voteCount")}
                  aria-label="Vote count"
                  defaultValue={voteCount}
                  min={0}
                  max={1000}
                  step={50}
                  onValueChange={createRangeValueUpdater("voteCount")}
                />
              </div>

              <Separator />

              {/* <!-- Actions --> */}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  type="reset"
                  disabled={!form.formState.isDirty}
                >
                  Clear
                </Button>
                <Button
                  size="sm"
                  className="flex-1"
                  type="submit"
                  disabled={!form.formState.isDirty}
                >
                  Apply
                </Button>
              </div>
            </form>
          </FormProvider>
        </PopoverContent>
      </Popover>
      {hasActiveFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            form.reset();
            onClear();
          }}
          className="gap-1"
          type="button"
        >
          <XIcon className="size-4" />
          Clear
        </Button>
      )}
    </div>
  );
}
