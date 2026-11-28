import { cn } from "cn";
import { DateTime } from "luxon";

import { DayItemsList } from "#components/calendar/day-items-list/day-items-list.tsx";

import type { CalendarDay } from "#components/calendar/types.d.ts";

export interface CalendarDayCellProps {
  day: CalendarDay;
  isToday: boolean;
}

function getDayNumberClassName(isToday: boolean, isCurrentMonth: boolean) {
  if (isToday) {
    return "bg-primary text-primary-foreground";
  }

  return isCurrentMonth ? "text-foreground" : "text-muted-foreground/70";
}

/**
 * Desktop calendar grid cell showing the date, item count and up to three
 * releases, with a "+N more" overflow.
 */
export function CalendarDayCell({ day, isToday }: CalendarDayCellProps) {
  const { date, isCurrentMonth, items } = day;

  return (
    <div
      aria-current={isToday ? "date" : undefined}
      aria-label={date.toLocaleString(DateTime.DATE_FULL)}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="gridcell"
      className={cn(
        "group/day min-h-32 rounded-md border p-2 transition-colors",
        isCurrentMonth
          ? `
            border-border/70 bg-background/50
            hover:border-primary/30 hover:bg-accent/30
          `
          : "border-border/30 bg-muted/10 text-muted-foreground/60",
        items.length > 0 && isCurrentMonth && "bg-card/80",
        isToday && "border-primary/70 bg-primary/5",
      )}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div
          className={cn(
            `
              flex size-7 items-center justify-center rounded-md text-sm
              font-semibold
            `,
            getDayNumberClassName(isToday, isCurrentMonth),
          )}
        >
          {date.day}
        </div>
        {items.length > 0 && (
          <span
            className="
              rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold
              text-muted-foreground
            "
          >
            {items.length}
          </span>
        )}
      </div>
      <DayItemsList day={day} limit={3} showMore />
    </div>
  );
}
