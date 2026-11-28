import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#components/_ui/dialog.tsx";
import { EntertainmentItem } from "#components/calendar/entertainment-item/entertainment-item.tsx";
import { formatDayTitle } from "#components/calendar/utilities/format-day-title.ts";

import type { CalendarDay } from "#components/calendar/types.d.ts";

export interface DayItemsListProps {
  day: CalendarDay;
  limit?: number;
  showMore?: boolean;
}

/**
 * List of releases for one day, with an optional limit and a "+N more" dialog
 * for the rest.
 */
export function DayItemsList({
  day,
  limit = Infinity,
  showMore = false,
}: DayItemsListProps) {
  const itemsToShow = day.items.slice(0, limit);

  return (
    <div className="space-y-1.5">
      {itemsToShow.map((item) => (
        <EntertainmentItem
          key={item.id}
          item={item}
          compact={limit !== Infinity}
        />
      ))}
      {showMore && day.items.length > limit && (
        <Dialog>
          <DialogTrigger asChild>
            <button
              className="
                w-full rounded-md px-2 py-1 text-left text-xs font-medium
                text-muted-foreground transition-colors
                hover:bg-white/5 hover:text-foreground
              "
              type="button"
            >
              +{day.items.length - limit} more
            </button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold">
                {formatDayTitle(day.date)}
              </DialogTitle>
              <DialogDescription>
                {day.items.length} item{day.items.length === 1 ? "" : "s"}
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 max-h-96 space-y-2 overflow-y-auto">
              {day.items.map((item) => (
                <EntertainmentItem key={item.id} item={item} />
              ))}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
