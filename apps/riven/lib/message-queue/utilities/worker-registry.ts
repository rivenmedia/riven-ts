import type { Worker } from "bullmq";

export const workerRegistry = new Map<string, Worker>();
