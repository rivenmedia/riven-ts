/**
 * Thrown when a selected stream can't be downloaded. The media item is left as it is.
 */
export class StreamUnavailableError extends Error {
  public override name = "StreamUnavailableError";
}
