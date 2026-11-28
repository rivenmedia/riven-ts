import { Field, ID, Int, ObjectType } from "type-graphql";

import { JobState } from "./enums/job-state.enum.ts";

@ObjectType({
  description:
    "A job in a flow tree. The tree is flattened; `parentId` links each entry to its parent.",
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

  @Field()
  public failureIgnoredByParent!: boolean;

  @Field(() => Int, {
    description: "The number of children left out of the flow.",
  })
  public hiddenChildCount!: number;
}
