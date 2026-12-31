import { deadStreamLinkScenario } from "./dead-stream-link.scenario.ts";
import { e2eBaselineScenario } from "./e2e-baseline.scenario.ts";
import { e2eLibraryScenario } from "./e2e-library.scenario.ts";
import { e2eManualScrapeScenario } from "./e2e-manual-scrape.scenario.ts";
import { e2eMovieRequestScenario } from "./e2e-movie-request.scenario.ts";
import { e2eQueuesScenario } from "./e2e-queues.scenario.ts";
import { e2eSettingsScenario } from "./e2e-settings.scenario.ts";

import type { MockScenario } from "../utilities/mock-scenario.ts";
import type { MockScenarioName } from "@repo/util-e2e";

export const scenarios: Record<MockScenarioName, MockScenario> = {
  [deadStreamLinkScenario.scenarioName]: deadStreamLinkScenario,
  [e2eBaselineScenario.scenarioName]: e2eBaselineScenario,
  [e2eLibraryScenario.scenarioName]: e2eLibraryScenario,
  [e2eManualScrapeScenario.scenarioName]: e2eManualScrapeScenario,
  [e2eMovieRequestScenario.scenarioName]: e2eMovieRequestScenario,
  [e2eQueuesScenario.scenarioName]: e2eQueuesScenario,
  [e2eSettingsScenario.scenarioName]: e2eSettingsScenario,
};
