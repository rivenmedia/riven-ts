import { z } from "zod";

/**
 * Reads a value that's left out when it's missing or unexpected.
 */
const lenient = <T extends z.ZodType>(schema: T) =>
  // oxlint-disable-next-line unicorn/prefer-top-level-await - zod's .catch() isn't a promise function
  schema.optional().catch(undefined);

const optionalString = lenient(z.string());
const optionalStrings = lenient(z.array(z.string()));
const optionalNumbers = lenient(z.array(z.number()));

/**
 * The parts of a stream's parsed title that are shown to the user.
 *
 * Each part is read on its own, so one unexpected value doesn't hide the rest.
 */
const StreamDetails = z.object({
  resolution: optionalString,
  quality: optionalString,
  remux: lenient(z.boolean()),
  codec: optionalString,
  bitDepth: optionalString,
  hdr: optionalStrings,
  audio: optionalStrings,
  channels: optionalStrings,
  seasons: optionalNumbers,
  episodes: optionalNumbers,
  languages: optionalStrings,
  size: optionalString,
});

function formatNumbers(label: string, numbers: number[] = []) {
  const [first] = numbers;

  if (first === undefined) {
    return undefined;
  }

  if (numbers.length === 1) {
    return `${label} ${first.toString()}`;
  }

  const last = numbers.at(-1) ?? first;
  const isRange = numbers.every((number, index) => number === first + index);

  return isRange
    ? `${label}s ${first.toString()}–${last.toString()}`
    : `${label}s ${numbers.join(", ")}`;
}

/**
 * @returns Short labels for what a stream contains, such as its resolution, codec and seasons
 */
export function describeStream(parsedData: Record<string, unknown>) {
  const details = StreamDetails.parse(parsedData);

  return [
    details.resolution === "unknown" ? undefined : details.resolution,
    details.quality,
    details.remux ? "REMUX" : undefined,
    details.codec?.toUpperCase(),
    details.bitDepth,
    ...(details.hdr ?? []),
    ...(details.audio ?? []),
    ...(details.channels ?? []),
    formatNumbers("Season", details.seasons),
    formatNumbers("Episode", details.episodes),
    ...(details.languages ?? []).map((language) => language.toUpperCase()),
    details.size,
  ].filter((label): label is string => Boolean(label));
}
