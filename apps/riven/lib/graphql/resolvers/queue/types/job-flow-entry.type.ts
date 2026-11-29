import { Field, ID, Int, ObjectType } from "type-graphql";

import { JobState } from "./enums/job-state.enum.ts";

@ObjectType({
  description:
    "A job in a flow tree. The tree is flattened; `parentQueueName` and `parentId` link each entry to its parent, as a job's ID is only unique within its queue.",
})
export class JobFlowEntry {
  @Field(() => ID)
  public id!: string;

  @Field()
  public queueName!: string;

  @Field(() => JobState)
  public state!: JobState;

  @Field(() => ID, { nullable: true })
  public parentId?: string | undefined;

  @Field(() => String, {
    nullable: true,
    description: "The queue of the parent job, or `null` for the root.",
  })
  public parentQueueName?: string | undefined;

  @Field()
  public failureIgnoredByParent!: boolean;

  @Field(() => Int, {
    description: "The number of children left out of the flow.",
  })
  public hiddenChildCount!: number;

  @Field({
    description:
      "Whether Riven knows the job's queue. A job in an unknown queue can't be opened.",
  })
  public queueKnown!: boolean;
}
