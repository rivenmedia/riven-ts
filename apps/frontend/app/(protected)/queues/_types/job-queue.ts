import type { ConnectionStatus } from "#components/connection-status-indicator/connection-status-indicator.tsx";
import type { JobState } from "../_utilities/job-states.ts";
import type { Route } from "next";

export type JobCounts = Readonly<Record<JobState, number>>;

interface QueueSummaryBase {
  name: string;
  isPaused: boolean;
  counts: JobCounts;
}

export interface FlowQueueSummary extends QueueSummaryBase {
  kind: "flow";
}

export interface SandboxedQueueSummary extends QueueSummaryBase {
  kind: "sandboxed";
}

export interface PluginQueueSummary extends QueueSummaryBase {
  kind: "plugin";
  plugin: { id: string; displayName: string };
}

/** The queue of HTTP requests that one of a plugin's data sources makes. */
export interface FetchQueueSummary extends QueueSummaryBase {
  kind: "fetch";
  plugin: { id: string; displayName: string };
}

export type QueueSummary =
  | FlowQueueSummary
  | SandboxedQueueSummary
  | PluginQueueSummary
  | FetchQueueSummary;

export interface JobMediaItem {
  title: string;
  subtitle?: string;
  detailsPath: Route;
}

export interface JobSummary {
  id: string;
  /** The BullMQ job name. */
  name: string;
  queueName: string;
  state: JobState;
  mediaItem?: JobMediaItem;
  attemptsMade: number;
  maxAttempts: number;
  /** ISO 8601. */
  createdAt: string;
  /** ISO 8601. */
  processedAt?: string;
  /** ISO 8601. */
  finishedAt?: string;
  /** ISO 8601. Delayed jobs only. */
  runAt?: string;
  /** Delayed jobs only. */
  delayReason?: "retry-backoff" | "scheduled";
  /** 0-100. Active jobs only. */
  progress?: number;
  /** Failed jobs only. */
  failedReason?: string;
  /** Waiting-children jobs only. */
  children?: { completed: number; total: number };
  /** Set for every job inside a flow; absent means top-level. */
  parent?: { id: string; queueName: string };
}

export interface FlowNode {
  id: string;
  queueName: string;
  state: JobState;
  failureIgnoredByParent?: boolean;
  /** Set to `false` when Riven doesn't know the job's queue, so the job can't be opened. */
  queueKnown?: boolean;
  /** The number of children left out of the flow. */
  hiddenChildCount: number;
  children: readonly FlowNode[];
}

/** A JSON value, formatted and capped at 100 KB. */
export interface JobJson {
  text: string;
  truncated: boolean;
}

export interface JobDetail extends JobSummary {
  stacktrace: readonly string[];
  /** The last 500 lines, and how many the job logged in total. */
  logs: { lines: readonly string[]; total: number };
  data: JobJson;
  returnValue?: JobJson;
  flow: FlowNode;
}

export interface JobPage {
  jobs: readonly JobSummary[];
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
}

export interface LiveStatus {
  connectionStatus: ConnectionStatus;
  reconnectAttempts: number;
  maxReconnectAttempts: number;
  /** ISO 8601. */
  lastUpdatedAt: string;
}

/** A time range of the throughput chart, as its `?range=` value. */
export type ThroughputRange = "1h" | "24h" | "7d" | "14d" | "30d";

/** How long Riven keeps job metrics. */
export type MetricsRetention =
  | "ONE_HOUR"
  | "ONE_WEEK"
  | "TWO_WEEKS"
  | "ONE_MONTH";

export interface ThroughputSlot {
  /** ISO 8601. */
  start: string;
  /** ISO 8601, exclusive. */
  end: string;
  completed: number;
  failed: number;
  /** `false` when Riven recorded none of the slot's minutes. */
  recorded: boolean;
}

export interface Throughput {
  /** The range of the slots, which Riven picks when the requested one isn't available. */
  range: ThroughputRange;
  /** The ranges the retention covers, shortest first. */
  availableRanges: ThroughputRange[];
  retention: MetricsRetention;
  /** ISO 8601. The start of the oldest recorded minute, or `null` when nothing is recorded. */
  recordingSince: string | null;
  /** Oldest first. */
  slots: ThroughputSlot[];
}

/** A throughput, or `"unavailable"` when Riven can't read it. */
export type ThroughputResult = Throughput | "unavailable";
