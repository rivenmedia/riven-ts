import { RESTDataSource } from "@apollo/datasource-rest";
import {
  Queue,
  QueueEvents,
  RateLimitError,
  UnrecoverableError,
  Worker,
} from "bullmq";
import { DateTime, Duration } from "luxon";
import { URL } from "node:url";
import z from "zod";

import { benchmark } from "../helpers/benchmark.ts";
import { json } from "../validation/json.ts";
import { urlSearchParamsCodec } from "../validation/url-search-params-parser.ts";
import { dataSourceContext } from "./context.ts";

import type {
  AugmentedRequest,
  DataSourceConfig,
  DataSourceFetchResult,
  DataSourceRequest,
  RequestOptions,
} from "@apollo/datasource-rest";
import type { KeyvAdapter } from "@apollo/utils.keyvadapter";
import type {
  ConnectionOptions,
  ParentOptions,
  RateLimiterOptions,
  Telemetry,
  Job,
} from "bullmq";
import type EventEmitter from "node:events";
import type { Promisable } from "type-fest";
import type { Logger } from "winston";

interface FetchJobInput {
  path: string;
  incomingRequest: DataSourceRequest | undefined;
  /**
   * Used to determine how to decode the request body.
   */
  bodyType: "json" | "url-search-params" | undefined;
  params: string;
}

type FetchResponse<T = unknown> = Pick<
  DataSourceFetchResult<T>,
  "parsedBody"
> & {
  response: {
    ok: boolean;
    status: number;
    statusText: string;
    headers: Record<string, string>;
  };
} & (
    | {
        success: true;
        responseTime: number;
        responseFromCache: boolean | undefined;
      }
    | { success: false }
  );

export class DataSourceHTTPError extends Error {
  public override name = "DataSourceHTTPError";

  public response!: DataSourceFetchResult<never>["response"];

  public constructor(response: DataSourceFetchResult<never>["response"]) {
    super(
      `${response.status.toString()} ${response.statusText} for ${response.url}`,
    );

    this.response = response;
  }
}

export interface BaseDataSourceConfig<
  T extends Record<string, unknown>,
> extends Omit<DataSourceConfig, "logger"> {
  settings: T;
  pluginSymbol: symbol;
  requestAttempts?: number;
  requestBackoffDelay?: number;
  logger: Logger;
  connection: ConnectionOptions;
  telemetry: Telemetry;
  userAgent: string;
}

export abstract class BaseDataSource<
  DataSourceSettings extends Record<string, unknown>,
> extends RESTDataSource {
  readonly #inFlightRequests = new Map<
    string,
    Promise<DataSourceFetchResult<unknown>>
  >();

  public abstract override readonly baseURL: string;

  public readonly serviceName: string;

  public readonly settings: DataSourceSettings;

  public override readonly logger: Logger;

  protected readonly rateLimiterOptions?: RateLimiterOptions | undefined;

  /**
   * Controls the concurrency (i.e. how many jobs it works on simultaneously) for the datasource worker.
   *
   * The default is `200`, as the worker only handles I/O operations, so a high concurrency can be used.
   *
   * This works in combination with the queue rate limiter to control the overall request rate from the datasource.
   *
   * If your API throws a lot of timeout errors, try reducing this value.
   *
   * @see https://docs.bullmq.io/guide/parallelism-and-concurrency#how-to-best-use-bullmqs-concurrency-then
   *
   * @default 200
   */
  protected readonly concurrency: number = 200;

  readonly #requestAttempts: number;

  readonly #requestBackoffDelay: number;

  readonly #queueId: string;

  readonly #connection: ConnectionOptions;

  #queueEventsPromise: Promise<QueueEvents> | undefined;

  public queue: Queue<FetchJobInput, FetchResponse>;

  public worker: Worker<FetchJobInput, FetchResponse>;

  readonly #keyv: KeyvAdapter;

  readonly #keyvPrefix = "httpcache:";

  /**
   * A set of HTTP status codes that should not be treated as fatal errors.
   *
   * When a response with one of these status codes is received, the datasource
   * will attempt to re-request the data after a delay, rather than immediately throwing an error.
   *
   * For all other 4xx and 5xx status codes, no retries will be made.
   */
  readonly #nonFatalStatusCodes = new Set([408, 425, 429, 500, 502, 503, 504]);

  public constructor({
    pluginSymbol,
    settings,
    requestAttempts = 3,
    requestBackoffDelay = 10_000,
    connection,
    telemetry,
    userAgent,
    ...apolloDataSourceOptions
  }: BaseDataSourceConfig<DataSourceSettings>) {
    super(apolloDataSourceOptions);

    this.#keyv = apolloDataSourceOptions.cache as KeyvAdapter;

    this.serviceName = this.constructor.name;
    this.#requestAttempts = requestAttempts;
    this.#requestBackoffDelay = requestBackoffDelay;
    this.#queueId = `${pluginSymbol.description ?? "unknown"}-${this.serviceName}-fetch-queue`;
    this.queue = new Queue(this.#queueId, {
      connection,
      telemetry,
    });

    this.#connection = connection;

    // Fix where the queue events start reading before any request job is added; see `#createQueueEvents`
    this.#getQueueEvents().catch(() => {
      // Requests await the queue events and receive this error themselves; this stops it being unhandled before then
    });

    this.worker = new Worker(
      this.#queueId,
      async (job, _token, signal) => {
        await job.log(`Processing request for ${job.data.path}`);

        try {
          const {
            timeTaken,
            result: { parsedBody, response, responseFromCache },
          } = await benchmark(async () => {
            this.logger.silly(
              [
                `[${this.serviceName}] Initiating request to ${new URL(job.data.path, this.baseURL).toString()}`,
                ...(job.data.params ? [`?${job.data.params}`] : []),
              ].join(""),
            );

            this.#decodeRequestBody(job);

            job.data.incomingRequest ??= {};
            job.data.incomingRequest.signal = signal;
            job.data.incomingRequest.params = urlSearchParamsCodec.decode(
              job.data.params,
            );
            job.data.incomingRequest.headers ??= {};
            job.data.incomingRequest.headers["user-agent"] = userAgent;

            return super.fetch(job.data.path, job.data.incomingRequest);
          });

          await job.log(
            `Request completed in ${(timeTaken / 1000).toFixed(2)} seconds`,
          );

          return {
            success: true,
            parsedBody,
            response: {
              ok: response.ok,
              status: response.status,
              statusText: response.statusText,
              headers: Object.fromEntries(response.headers),
            },
            responseTime: timeTaken,
            responseFromCache,
          };
        } catch (error) {
          if (signal?.aborted) {
            // Stop BullMQ from scheduling a retry via `moveToDelayed`, which fails
            // with "Missing key" if `removeJobTree` has already deleted the job.
            throw new UnrecoverableError(
              error instanceof Error ? error.message : String(error),
            );
          }

          const hasRemainingAttempts =
            job.attemptsStarted !== this.#requestAttempts;

          const isFatalHttpStatusCode =
            error instanceof DataSourceHTTPError &&
            !this.#nonFatalStatusCodes.has(error.response.status);

          const shouldRetry = hasRemainingAttempts && !isFatalHttpStatusCode;

          if (shouldRetry) {
            throw error;
          }

          if (error instanceof DataSourceHTTPError) {
            return {
              success: false,
              parsedBody: null,
              response: {
                headers: Object.fromEntries(error.response.headers),
                ok: error.response.ok,
                status: error.response.status,
                statusText: error.response.statusText,
              },
            };
          }

          throw error;
        }
      },
      {
        connection,
        ...(this.rateLimiterOptions && { limiter: this.rateLimiterOptions }),
        telemetry,
        concurrency: Math.max(1, Math.floor(this.concurrency)),
        removeOnComplete: {
          age: 60,
          count: 5000,
        },
        removeOnFail: {
          age: 60 * 60 * 24,
          count: 5000,
        },
      },
    );

    this.logger = apolloDataSourceOptions.logger;

    for (const resource of [this.queue, this.worker]) {
      this.#logErrors(resource);
    }

    this.settings = settings;
  }

  /**
   * Closes the request queue, its worker and the queue events, so none of them keep using the Redis connection.
   *
   * @param force Close the worker without waiting for its in-progress requests to finish.
   */
  public async close(force = false) {
    await this.worker.close(force);
    await this.queue.close();

    // Failing to create the queue events was already logged when it happened
    const queueEvents = await this.#queueEventsPromise?.catch(() => undefined);

    if (!queueEvents) {
      return;
    }

    try {
      await queueEvents.close();
    } catch (error) {
      this.logger.error(`${this.#queueId} QueueEvents failed to close`, {
        err: error,
      });
    }
  }

  /**
   * Gets the queue events, creating them if they don't exist yet.
   *
   * If creating them fails (e.g. Redis is briefly unavailable), the next call tries again.
   */
  #getQueueEvents() {
    this.#queueEventsPromise ??= this.#createQueueEvents().catch(
      (error: unknown) => {
        this.#queueEventsPromise = undefined;

        this.logger.error(`${this.#queueId} QueueEvents error`, { err: error });

        throw error;
      },
    );

    return this.#queueEventsPromise;
  }

  #logErrors(resource: Queue | QueueEvents | Worker) {
    (resource as EventEmitter).on("error", (error: unknown) => {
      this.logger.error(`${this.#queueId} ${resource.constructor.name} error`, {
        err: error,
      });
    });
  }

  /**
   * Creates the queue events that report when each request job finishes.
   *
   * By default, queue events only receive events added after their first read of the event stream,
   * which happens some time after they connect. A request job that finishes in between would never be reported,
   * leaving its request waiting forever. Instead, the queue events start reading from the latest event that exists
   * before any request job is added.
   */
  async #createQueueEvents() {
    const client = await this.queue.client;
    const [latestEvent] = await client.xrevrange(
      this.queue.toKey("events"),
      "+",
      "-",
      "COUNT",
      1,
    );

    const queueEvents = new QueueEvents(this.#queueId, {
      connection: this.#connection,
      lastEventId: latestEvent?.[0] ?? "0-0",
    });

    this.#logErrors(queueEvents);

    return queueEvents;
  }

  #decodeRequestBody(job: Job<FetchJobInput, FetchResponse>) {
    const { bodyType } = job.data;

    if (!bodyType || !job.data.incomingRequest?.body) {
      return;
    }

    if (typeof job.data.incomingRequest.body !== "string") {
      throw new UnrecoverableError("Unable to decode non-string request body.");
    }

    if (bodyType === "url-search-params") {
      job.data.incomingRequest.body = urlSearchParamsCodec.decode(
        job.data.incomingRequest.body,
      );

      return;
    }

    job.data.incomingRequest.body = json(
      z.record(z.string(), z.unknown()),
    ).decode(job.data.incomingRequest.body);
  }

  #parseHTTPDate(dateString: string): number | null {
    try {
      return DateTime.fromHTTP(dateString).diffNow().toMillis();
    } catch {
      return null;
    }
  }

  #parseRetryAfterHeader(retryAfterHeader: string | number): number | null {
    if (typeof retryAfterHeader === "number") {
      return retryAfterHeader;
    }

    const httpDate = this.#parseHTTPDate(retryAfterHeader);

    if (httpDate !== null) {
      return httpDate;
    }

    const retryAfterSeconds = Math.trunc(Number(retryAfterHeader));

    if (Number.isNaN(retryAfterSeconds)) {
      return null;
    }

    // If the Retry-After header is a string, it's the number of **seconds** to wait
    return retryAfterSeconds * 1000;
  }

  #urlSearchParamsFromRecord(
    params: Record<string, string | undefined> | undefined,
  ): URLSearchParams {
    const usp = new URLSearchParams();

    if (params) {
      for (const [name, value] of Object.entries(params)) {
        if (value !== undefined) {
          usp.set(name, value);
        }
      }
    }

    return usp;
  }

  // Generate an outgoing request, after applying any request modifications.
  // This is mostly copied from RESTDataSource, as there was no native way to determine
  // whether a request is cached without actually performing subsequent fetch.
  async #createAugmentedRequest(
    path: string,
    incomingRequest?: DataSourceRequest,
  ): Promise<{
    augmentedRequest: AugmentedRequest;
    url: URL;
  }> {
    const augmentedRequest: AugmentedRequest = {
      ...incomingRequest,
      params:
        incomingRequest?.params instanceof URLSearchParams
          ? incomingRequest.params
          : this.#urlSearchParamsFromRecord(incomingRequest?.params),
      headers: incomingRequest?.headers ?? {},
    };

    augmentedRequest.method ??= "GET";

    await this.willSendRequest?.(path, augmentedRequest);

    const downcasedHeaders: Record<string, string> = {};

    // Map incoming headers to lower-case headers
    for (const [key, value] of Object.entries(augmentedRequest.headers)) {
      downcasedHeaders[key.toLowerCase()] = value;
    }

    augmentedRequest.headers = downcasedHeaders;

    const url = await this.resolveURL(path, augmentedRequest);

    // Append params to existing params in the path
    for (const [name, value] of augmentedRequest.params) {
      url.searchParams.append(name, value);
    }

    if (this.shouldJSONSerializeBody(augmentedRequest.body)) {
      augmentedRequest.body = JSON.stringify(augmentedRequest.body);

      // If Content-Type header has not been previously set, set to application/json
      augmentedRequest.headers["content-type"] ??= "application/json";
    }

    return {
      augmentedRequest,
      url,
    };
  }

  #determineRequestBodyType(body: unknown) {
    if (!body) {
      return;
    }

    if (body instanceof URLSearchParams) {
      return "url-search-params";
    }

    if (typeof body === "object") {
      return "json";
    }

    if (typeof body === "string") {
      try {
        JSON.parse(body);
      } catch {
        throw new UnrecoverableError(
          "Unable to determine the request body type: invalid JSON string.",
        );
      }

      return "json";
    }

    throw new UnrecoverableError("Unable to determine the request body type.");
  }

  async #createRequestJob(
    path: string,
    request: AugmentedRequest,
    cacheKey: string,
    parentOptions?: ParentOptions,
  ) {
    const bodyType = this.#determineRequestBodyType(request.body);

    if (bodyType === "url-search-params") {
      request.body = urlSearchParamsCodec.encode(
        request.body as URLSearchParams,
      );
    }

    return this.queue.add(
      cacheKey,
      {
        path,
        incomingRequest: request as DataSourceRequest,
        bodyType,
        params: urlSearchParamsCodec.encode(request.params),
      },
      {
        ...(parentOptions && { parent: parentOptions }),
        attempts: this.#requestAttempts,
        backoff: {
          type: "exponential",
          delay: this.#requestBackoffDelay,
          jitter: 0.5,
        },
        removeDependencyOnFailure: true,
      },
    );
  }

  /**
   * BullMQ's `job.waitUntilFinished` only listens for `completed` and `failed`
   * events and ignores `removed`. Without handling `removed`, clearing a parent
   * flow tree leaves this promise—and its `#inFlightRequests` entry—pending forever.
   */
  async #waitForRequestJob(
    job: Job<FetchJobInput, FetchResponse>,
    queueEvents: QueueEvents,
  ): Promise<FetchResponse> {
    const jobId = job.id;

    if (!jobId) {
      return job.waitUntilFinished(queueEvents);
    }

    const removed = Promise.withResolvers<never>();

    const onRemoved = ({ jobId: removedJobId }: { jobId: string }) => {
      if (removedJobId === jobId) {
        removed.reject(
          new Error(
            `[${this.serviceName}] Request job ${jobId} was removed before finishing`,
          ),
        );
      }
    };

    queueEvents.on("removed", onRemoved);

    const finished = job.waitUntilFinished(queueEvents);

    // Prevent an unhandled rejection if `removed` settles the race first and
    // `waitUntilFinished` later rejects (e.g. when the queue closes).
    finished.catch(() => undefined);

    try {
      return await Promise.race([finished, removed.promise]);
    } finally {
      queueEvents.off("removed", onRemoved);
    }
  }

  async #fetchViaQueue<T>(
    path: string,
    augmentedRequest: AugmentedRequest,
    url: URL,
    cacheKey: string,
  ): Promise<DataSourceFetchResult<T>> {
    const isCached = Boolean(
      await this.#keyv.get(`${this.#keyvPrefix}${cacheKey}`),
    );

    if (isCached) {
      // If we have a cached response, bypass the message queue and fetch directly
      return super.fetch(path, augmentedRequest as DataSourceRequest);
    }

    const context = dataSourceContext.getStore();

    const jobParentOptions = context?.job.id
      ? ({
          id: context.job.id,
          queue: context.job.queueQualifiedName,
        } satisfies ParentOptions)
      : undefined;

    // The queue events must know where to start reading before the job is added, so they cannot miss it finishing
    const queueEvents = await this.#getQueueEvents();

    const job = await this.#createRequestJob(
      path,
      augmentedRequest,
      cacheKey,
      jobParentOptions,
    );

    const result = await this.#waitForRequestJob(job, queueEvents);

    const clonedResponse = new Response(null, result.response);

    if (!result.success) {
      throw new DataSourceHTTPError(clonedResponse);
    }

    const commonResponseFields = {
      response: clonedResponse,
      // The following fields aren't used by our application,
      // but must be included to satisfy the return type.
      responseFromCache: result.responseFromCache ?? false,
      requestDeduplication: undefined as never,
      httpCache: {
        cacheWritePromise: Promise.resolve(),
      },
    } as const satisfies Pick<
      DataSourceFetchResult<T>,
      "responseFromCache" | "requestDeduplication" | "httpCache" | "response"
    >;

    const logMessage = result.responseFromCache
      ? `[${this.serviceName}] Returned cached response for ${augmentedRequest.method ?? "GET"} ${url.toString()}`
      : `[${this.serviceName}] HTTP ${result.response.status.toString()} response for ${augmentedRequest.method ?? "GET"} ${url.toString()} in ${(result.responseTime / 1000).toFixed(2)} seconds`;

    if (!result.response.ok) {
      throw new DataSourceHTTPError(clonedResponse);
    }

    this.logger.http(logMessage);

    return {
      parsedBody: result.parsedBody as T,
      ...commonResponseFields,
    };
  }

  public override async fetch<T>(
    path: string,
    incomingRequest?: DataSourceRequest,
  ) {
    const { augmentedRequest, url } = await this.#createAugmentedRequest(
      path,
      incomingRequest,
    );

    const cacheKey = this.cacheKeyFor(url, augmentedRequest as never);

    const deduplicatableMethods = new Set<(typeof augmentedRequest)["method"]>([
      "GET",
      "HEAD",
    ]);

    if (!deduplicatableMethods.has(augmentedRequest.method ?? "GET")) {
      return this.#fetchViaQueue<T>(path, augmentedRequest, url, cacheKey);
    }

    const inFlight = this.#inFlightRequests.get(cacheKey);

    if (inFlight) {
      return inFlight as Promise<DataSourceFetchResult<T>>;
    }

    const request = this.#fetchViaQueue<T>(
      path,
      augmentedRequest,
      url,
      cacheKey,
    ).finally(() => {
      this.#inFlightRequests.delete(cacheKey);
    });

    this.#inFlightRequests.set(cacheKey, request);

    return request;
  }

  public override async throwIfResponseIsError({
    request,
    response,
  }: {
    url: URL;
    request: RequestOptions;
    response: DataSourceFetchResult<unknown>["response"];
    parsedBody: unknown;
  }) {
    if (response.ok) {
      return;
    }

    if (response.status === 429) {
      const defaultWaitMs = 10_000;
      const waitMs = this.#parseRetryAfterHeader(
        response.headers.get("Retry-After") ?? "",
      );

      await this.didEncounterRateLimit(
        request,
        response,
        waitMs === null || waitMs <= 0 ? defaultWaitMs : waitMs,
      );
    }

    throw new DataSourceHTTPError(response);
  }

  protected override didEncounterError(
    error: Error,
    _request: RequestOptions,
    url: URL,
  ): void {
    if (error instanceof RateLimitError) {
      return;
    }

    if (error instanceof UnrecoverableError) {
      return;
    }

    if (error.name === "AbortError") {
      return;
    }

    if ("code" in error && error.code === "ETIMEDOUT") {
      this.logger.warn(
        `[${this.serviceName}] Request to ${url.toString()} timed out.`,
      );

      return;
    }

    this.logger.error(`[${this.serviceName}] API Error for ${url.toString()}`, {
      err: error,
    });
  }

  protected didEncounterRateLimit(
    _request: RequestOptions,
    response: DataSourceFetchResult<unknown>["response"],
    waitMs: number,
  ): Promisable<void>;

  protected async didEncounterRateLimit(
    _request: RequestOptions,
    response: DataSourceFetchResult<unknown>["response"],
    waitMs: number,
  ): Promise<void> {
    await this.queue.rateLimit(waitMs);

    const formattedWaitTime = Duration.fromMillis(waitMs).rescale().toHuman();

    this.logger.warn(
      `[${this.serviceName}] Received 429 Too Many Requests response for ${response.url}; retrying after ${formattedWaitTime}`,
    );

    throw Worker.RateLimitError();
  }

  public abstract validate(): Promisable<boolean>;
}

export type { RateLimiterOptions } from "bullmq";
