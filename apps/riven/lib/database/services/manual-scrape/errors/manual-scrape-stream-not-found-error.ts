/**
 * Thrown when a stream is selected that isn't in the item's latest manual scrape,
 * either because the scrape expired or because it never returned that stream.
 */
export class ManualScrapeStreamNotFoundError extends Error {
  public constructor(infoHash: string, title: string) {
    super(
      `Stream ${infoHash} isn't in the latest manual scrape of ${title}. The results may have expired, so scrape again.`,
    );

    this.name = "ManualScrapeStreamNotFoundError";
  }
}
