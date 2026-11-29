"use client";

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "#components/_ui/tabs.tsx";

import { CodeBlock } from "../code-block/code-block.tsx";

import type { JobJson } from "../../../../../_types/job-queue.ts";
import type { JobState } from "../../../../../_utilities/job-states.ts";

export interface JobDataTabsProps {
  data: JobJson;
  returnValue?: JobJson | undefined;
  state: JobState;
}

/** Formatted JSON, noting when Riven cut it short. */
function JobJsonBlock({ json, label }: { json: JobJson; label: string }) {
  return (
    <div className="flex flex-col gap-2">
      {json.truncated ? (
        <p className="text-xs text-muted-foreground">
          Truncated, showing the first 100 KB
        </p>
      ) : null}
      <CodeBlock label={label}>{json.text}</CodeBlock>
    </div>
  );
}

/** Tabs for a job's input data and its return value. */
export function JobDataTabs({ data, returnValue, state }: JobDataTabsProps) {
  return (
    <Tabs defaultValue="input">
      <TabsList>
        <TabsTrigger value="input">Input data</TabsTrigger>
        <TabsTrigger value="return">Return value</TabsTrigger>
      </TabsList>
      <TabsContent value="input">
        <JobJsonBlock json={data} label="Input data" />
      </TabsContent>
      <TabsContent value="return">
        {returnValue === undefined ? (
          <p className="text-sm text-muted-foreground">
            {state === "failed"
              ? "No return value. The job failed before it finished."
              : "No return value."}
          </p>
        ) : (
          <JobJsonBlock json={returnValue} label="Return value" />
        )}
      </TabsContent>
    </Tabs>
  );
}
