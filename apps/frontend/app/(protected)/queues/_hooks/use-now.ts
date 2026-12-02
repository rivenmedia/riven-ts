import { DateTime } from "luxon";
import { useEffect, useState } from "react";

const tickMs = 1000;

/**
 * The current time as an ISO 8601 string, for relative times and durations.
 *
 * It returns `serverNow` until the page has mounted, so the hydrated markup matches the server's.
 * After that it returns the client's time, updated every second.
 */
export function useNow(serverNow: string) {
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(DateTime.utc().toISO());
    }, tickMs);

    return () => {
      clearInterval(interval);
    };
  }, []);

  return now;
}
