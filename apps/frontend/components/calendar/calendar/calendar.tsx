"use client";

import { ChevronLeft, ChevronRight, Film, Tv } from "lucide-react";
import { DateTime } from "luxon";
import { useMemo, useState } from "react";
import { useMedia } from "react-use";

import { Button } from "#components/_ui/button.tsx";
import { CalendarDayCell } from "#components/calendar/calendar-day-cell/calendar-day-cell.tsx";
import { CalendarMobileDayCard } from "#components/calendar/calendar-mobile-day-card/calendar-mobile-day-card.tsx";
import { TypeFilterChips } from "#components/calendar/type-filter-chips/type-filter-chips.tsx";

import { useCalendar } from "./use-calendar.ts";

import type { MediaItemType } from "#app/_types/__generated__/graphql.ts";
import type { EntertainmentItemData } from "#components/calendar/types.d.ts";
import type { CalendarMonth } from "./use-calendar.ts";

export interface CalendarProps {
  items: EntertainmentItemData[];
  /** The month to display initially. Defaults to the current month. */
  initialMonth?: CalendarMonth;
}

/**
 * Monthly release calendar with type filters. Shows a grid on desktop and a
 * list of day cards on mobile.
 */
export function Calendar({ items, initialMonth }: CalendarProps) {
  const {
    dayNames,
    selectedMonth,
    setSelectedMonth,
    currentMonthDays,
    isToday,
    isCurrentMonth,
    resetToToday,
  } = useCalendar(initialMonth);

  const shouldRenderMobileCalendar = useMedia("(max-width: 768px)", false);

  const filterOptions = [
    { id: "movies", label: "Movies", type: "movie", icon: Film },
    { id: "episodes", label: "Episodes", type: "episode", icon: Tv },
    { id: "shows", label: "Shows", type: "show", icon: Tv },
    { id: "seasons", label: "Seasons", type: "season", icon: Tv },
  ] as const;

  const [selectedFilters, setSelectedFilters] = useState(
    Object.fromEntries(filterOptions.map(({ type }) => [type, true])) as Record<
      MediaItemType,
      boolean
    >,
  );

  const filteredItems = useMemo(() => {
    const result: Record<string, EntertainmentItemData[]> = {};

    for (const item of items) {
      if (!item.releaseDate || !selectedFilters[item.type]) {
        continue;
      }

      const dateKey = DateTime.fromISO(item.releaseDate).startOf("day").toISO();
      const dayItems = (result[dateKey] ??= []);

      dayItems.push(item);
    }

    return result;
  }, [items, selectedFilters]);

  const calendarDays = currentMonthDays.map((interval) => {
    const dateKey = interval.start.toISO();

    return {
      date: interval.start,
      isCurrentMonth: isCurrentMonth(interval.start),
      items: filteredItems[dateKey] ?? [],
      dateKey,
    };
  });

  function renderMobileCalendar() {
    const visibleMonthDays = calendarDays.filter(
      (day) => day.isCurrentMonth && day.items.length > 0,
    );

    if (visibleMonthDays.length === 0) {
      return (
        <div
          className="
            rounded-md border border-dashed border-border bg-background/40 p-8
            text-center text-muted-foreground
          "
        >
          No releases match the current filters for this month.
        </div>
      );
    }

    return (
      <ul className="space-y-2">
        {visibleMonthDays.map((day) => (
          <CalendarMobileDayCard
            key={day.dateKey}
            day={day}
            isToday={isToday(day.date)}
          />
        ))}
      </ul>
    );
  }

  function renderDesktopCalendar() {
    return (
      <div
        className="
          grid grid-cols-7 gap-px overflow-hidden rounded-md border
          border-border/70 bg-border/70
        "
      >
        {dayNames.map((day) => (
          <div
            key={day}
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
            role="columnheader"
            className="
              bg-muted/40 px-3 py-2 text-center text-xs font-bold
              text-muted-foreground uppercase
            "
          >
            {day}
          </div>
        ))}
        {calendarDays.map((day) => (
          <CalendarDayCell
            key={day.dateKey}
            day={day}
            isToday={isToday(day.date)}
          />
        ))}
      </div>
    );
  }

  return (
    <>
      <header
        className="
          flex flex-col gap-4 border-b border-border/60 pb-5
          md:flex-row md:items-end md:justify-between
        "
      >
        <h1 className="truncate text-3xl font-bold tracking-tight">
          {selectedMonth.toFormat("LLLL yyyy")}
        </h1>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={resetToToday}>
            Today
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Previous month"
            onClick={() => {
              setSelectedMonth(selectedMonth.minus({ months: 1 }));
            }}
            type="button"
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Next month"
            onClick={() => {
              setSelectedMonth(selectedMonth.plus({ months: 1 }));
            }}
            type="button"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </header>
      <TypeFilterChips
        options={filterOptions}
        filters={selectedFilters}
        onChange={setSelectedFilters}
      />
      <section
        role="grid"
        className="
          overflow-hidden rounded-md border border-border/60 bg-card/30
        "
      >
        <div
          className="
            p-2
            md:p-3
          "
        >
          {shouldRenderMobileCalendar
            ? renderMobileCalendar()
            : renderDesktopCalendar()}
        </div>
      </section>
    </>
  );
}
