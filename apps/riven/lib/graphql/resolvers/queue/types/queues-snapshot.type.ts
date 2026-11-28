import { Field, ObjectType } from "type-graphql";

import { QueueSummary } from "./queue-summary.type.ts";

@ObjectType({ description: "The whole view of the queues overview." })
export class QueuesSnapshot {
  @Field(() => [QueueSummary])
  public queues!: QueueSummary[];
}
