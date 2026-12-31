export const mockScenarioNames = [
  "dead-stream-link",
  "e2e-baseline",
  "e2e-library",
  "e2e-manual-scrape",
  "e2e-movie-request",
  "e2e-queues",
  "e2e-settings",
] as const;

export type MockScenarioName = (typeof mockScenarioNames)[number];
