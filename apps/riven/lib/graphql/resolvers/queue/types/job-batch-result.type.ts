import { Field, ID, ObjectType } from "type-graphql";

import { JobBatchFailure } from "./job-batch-failure.type.ts";

@ObjectType({ description: "The outcome of an action on a list of jobs." })
export class JobBatchResult {
  @Field(() => [ID])
  public succeeded!: string[];

  @Field(() => [JobBatchFailure])
  public failed!: JobBatchFailure[];
}
