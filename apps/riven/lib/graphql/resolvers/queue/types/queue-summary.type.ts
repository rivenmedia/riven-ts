import { Field, ID, ObjectType } from "type-graphql";

import { QueueKind } from "./enums/queue-kind.enum.ts";
import { JobCounts } from "./job-counts.type.ts";
import { QueuePlugin } from "./queue-plugin.type.ts";

@ObjectType()
export class QueueSummary {
  @Field(() => ID)
  public name!: string;

  @Field(() => QueueKind)
  public kind!: QueueKind;

  @Field()
  public isPaused!: boolean;

  @Field(() => JobCounts)
  public counts!: JobCounts;

  @Field(() => QueuePlugin, {
    nullable: true,
    description: "Set for plugin and fetch queues only.",
  })
  public plugin?: QueuePlugin | undefined;
}
