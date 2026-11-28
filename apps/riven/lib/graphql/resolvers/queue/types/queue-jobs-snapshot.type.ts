import { Field, ObjectType } from "type-graphql";

import { QueueJobPage } from "./queue-job-page.type.ts";
import { QueueSummary } from "./queue-summary.type.ts";

@ObjectType({ description: "The whole view of a page of a queue's jobs." })
export class QueueJobsSnapshot {
  @Field(() => QueueSummary)
  public queue!: QueueSummary;

  @Field(() => QueueJobPage)
  public jobPage!: QueueJobPage;
}
