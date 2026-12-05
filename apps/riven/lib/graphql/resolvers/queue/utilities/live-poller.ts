import { createHash } from "node:crypto";

/** What a live page receives: the whole view, or a notice that it can't be read. */
export type LiveEmission<T> =
  | { kind: "snapshot"; value: T }
  | { kind: "unavailable"; reason: string };

type Push<T> = (emission: LiveEmission<T>) => void;

const DONE = Object.freeze({ done: true, value: undefined });

/**
 * One subscriber's iterator.
 *
 * Every emission is a whole view, so a subscriber that falls behind only keeps the latest.
 */
function createChannel<T>(onReturn: () => void) {
  let pending: LiveEmission<T> | undefined = undefined;
  let reader:
    | PromiseWithResolvers<IteratorResult<LiveEmission<T>, undefined>>
    | undefined = undefined;
  let isDone = false;

  const finish = () => {
    if (isDone) {
      return;
    }

    isDone = true;
    pending = undefined;
    reader?.resolve(DONE);
    reader = undefined;

    onReturn();
  };

  const push: Push<T> = (emission) => {
    if (isDone) {
      return;
    }

    if (reader) {
      reader.resolve({ done: false, value: emission });

      reader = undefined;
    } else {
      pending = emission;
    }
  };

  const iterator: AsyncIterableIterator<LiveEmission<T>, undefined> = {
    async next() {
      if (isDone) {
        return DONE;
      }

      if (pending) {
        const value = pending;

        pending = undefined;

        return { done: false, value };
      }

      reader = Promise.withResolvers();

      return reader.promise;
    },
    async return() {
      finish();

      return Promise.resolve(DONE);
    },
    async throw(error: unknown) {
      finish();

      return Promise.reject(
        error instanceof Error ? error : new Error(String(error)),
      );
    },
    [Symbol.asyncIterator]() {
      return this;
    },
  };

  return { iterator, push };
}

/** Polls one view for every subscriber to it, and emits only when the view changes. */
class Poller<T> {
  readonly #subscribers = new Set<Push<T>>();

  readonly #load: () => Promise<T>;

  readonly #intervalMs: () => number;

  readonly #onStop: () => void;

  readonly #onUnavailable: (error: unknown) => void;

  #lastEmission: LiveEmission<T> | undefined;

  #lastHash: string | undefined;

  #timer: NodeJS.Timeout | undefined;

  #isPolling = false;

  #isPollRequested = false;

  #isStopped = false;

  public readonly queueName: string | null;

  public constructor(
    queueName: string | null,
    options: {
      load: () => Promise<T>;
      intervalMs: () => number;
      onStop: () => void;
      onUnavailable: (error: unknown) => void;
    },
  ) {
    this.queueName = queueName;
    this.#load = options.load;
    this.#intervalMs = options.intervalMs;
    this.#onStop = options.onStop;
    this.#onUnavailable = options.onUnavailable;
  }

  /** Adds a subscriber, which receives the latest emission straight away. */
  public add(push: Push<T>) {
    this.#subscribers.add(push);

    if (this.#lastEmission) {
      push(this.#lastEmission);
    }
  }

  /** Removes a subscriber, and stops polling when it was the last one. */
  public remove(push: Push<T>) {
    this.#subscribers.delete(push);

    if (this.#subscribers.size === 0) {
      this.#stop();
    }
  }

  /** Polls now. A poll that is already running is followed by another one. */
  public poll() {
    if (this.#isStopped) {
      return;
    }

    if (this.#isPolling) {
      this.#isPollRequested = true;

      return;
    }

    clearTimeout(this.#timer);

    this.#timer = undefined;
    this.#isPolling = true;

    void this.#run();
  }

  async #run() {
    try {
      const value = await this.#load();
      // SHA-1 only detects changes here; it protects nothing.
      // oxlint-disable-next-line sonarjs/hashing
      const hash = createHash("sha1")
        .update(JSON.stringify(value))
        .digest("hex");

      if (hash !== this.#lastHash) {
        this.#lastHash = hash;

        this.#emit({ kind: "snapshot", value });
      }
    } catch (error) {
      // The first successful poll afterwards sends a full snapshot, even if nothing changed.
      this.#lastHash = undefined;

      if (!this.#isStopped && this.#lastEmission?.kind !== "unavailable") {
        this.#onUnavailable(error);
        this.#emit({
          kind: "unavailable",
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      this.#isPolling = false;
    }

    if (this.#isPollRequested) {
      this.#isPollRequested = false;

      this.poll();
    } else {
      this.#schedule();
    }
  }

  #emit(emission: LiveEmission<T>) {
    if (this.#isStopped) {
      return;
    }

    this.#lastEmission = emission;

    for (const push of this.#subscribers) {
      push(emission);
    }
  }

  #schedule() {
    if (this.#isStopped) {
      return;
    }

    this.#timer = setTimeout(() => {
      this.#timer = undefined;

      this.poll();
    }, this.#intervalMs());

    // An open page must not keep the process alive.
    this.#timer.unref();
  }

  #stop() {
    this.#isStopped = true;

    clearTimeout(this.#timer);

    this.#timer = undefined;

    this.#onStop();
  }
}

/**
 * Shared pollers for the live queue pages, one for each key.
 *
 * A poller starts with its first subscriber and emits straight away. It then polls every
 * interval, emits only when the SHA-1 of the view's JSON changes, and stops when its last
 * subscriber leaves.
 */
export class LivePollers {
  readonly #pollers = new Map<string, Poller<unknown>>();

  readonly #intervalMs: () => number;

  readonly #onUnavailable: (key: string, error: unknown) => void;

  /**
   * @param options.intervalMs The time between polls, read each time a poll is scheduled.
   * @param options.onUnavailable Called with the error that starts each outage of a view.
   */
  public constructor(options: {
    intervalMs: () => number;
    onUnavailable?: (key: string, error: unknown) => void;
  }) {
    this.#intervalMs = options.intervalMs;
    this.#onUnavailable = options.onUnavailable ?? (() => undefined);
  }

  /**
   * Subscribes to a view.
   *
   * @param key Identifies the view. Subscribers with the same key share one poller.
   * @param queueName The queue the view shows, or `null` for a view of every queue.
   * @param load Loads the view. A subscriber that joins an existing poller uses its `load`.
   */
  public subscribe<T>(
    key: string,
    queueName: string | null,
    load: () => Promise<T>,
  ): AsyncIterableIterator<LiveEmission<T>, undefined> {
    const existing = this.#pollers.get(key) as Poller<T> | undefined;
    const poller =
      existing ??
      new Poller<T>(queueName, {
        load,
        intervalMs: this.#intervalMs,
        onUnavailable: (error) => {
          this.#onUnavailable(key, error);
        },
        onStop: () => {
          if (this.#pollers.get(key) === poller) {
            this.#pollers.delete(key);
          }
        },
      });

    const { iterator, push } = createChannel<T>(() => {
      poller.remove(push);
    });

    poller.add(push);

    if (!existing) {
      this.#pollers.set(key, poller as Poller<unknown>);
      poller.poll();
    }

    return iterator;
  }

  /**
   * Polls now every view of the given queue, and every view of all queues.
   */
  public poke(queueName: string) {
    for (const poller of this.#pollers.values()) {
      if (poller.queueName === null || poller.queueName === queueName) {
        poller.poll();
      }
    }
  }
}
