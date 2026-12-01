import { DateTime, Duration } from "luxon";

export function formatCount(value: number, locale: string) {
  return new Intl.NumberFormat(locale).format(value);
}

/** 0.2 s, 32.4 s, 4 min 12 s, 2 h 5 min. Always one decimal under a minute. */
export function formatDuration(milliseconds: number) {
  if (milliseconds <= 0) {
    return "-";
  }

  const fractionDigits = Math.round(milliseconds / 100) < 600 ? 1 : 0;

  return Duration.fromMillis(milliseconds)
    .shiftTo("hours", "minutes", "seconds")
    .toHuman({
      compactDisplay: "short",
      showZeros: false,
      trailingZeroDisplay: "auto",
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
      unitDisplay: "narrow",
      roundingIncrement: 1,
    });
}

/** The duration from one ISO time to another. Never negative: an overdue time reads as 0.0 s. */
export function formatSpan(from: string, to: string) {
  const milliseconds = DateTime.fromISO(to)
    .diff(DateTime.fromISO(from))
    .toMillis();

  return formatDuration(Math.max(0, milliseconds));
}

export function formatRelativeTime(iso: string, now: string, locale: string) {
  return DateTime.fromISO(iso).toRelative({
    base: DateTime.fromISO(now),
    locale,
  });
}

/** "26 Nov, 13:49:51" in en-GB, in the local zone. */
export function formatDateTime(iso: string, locale: string) {
  return DateTime.fromISO(iso).setLocale(locale).toFormat("d MMM, HH:mm:ss");
}

/** "13:52" in en-GB, in the local zone. */
export function formatClockTime(iso: string, locale: string) {
  return DateTime.fromISO(iso).setLocale(locale).toFormat("HH:mm");
}

/**
 * The attempts a job made, out of its maximum when it can retry: "2 / 3", or "1" for a
 * job with one attempt.
 */
export function formatAttempts(
  { attemptsMade, maxAttempts }: { attemptsMade: number; maxAttempts: number },
  separator: " / " | " of ",
) {
  return maxAttempts > 1
    ? `${attemptsMade.toString()}${separator}${maxAttempts.toString()}`
    : attemptsMade.toString();
}
