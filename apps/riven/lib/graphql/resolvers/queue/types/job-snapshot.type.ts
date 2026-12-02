import { Field, ObjectType } from "type-graphql";

import { QueueJobDetail } from "./queue-job-detail.type.ts";

@ObjectType({ description: "The whole view of a job." })
export class JobSnapshot {
  @Field(() => QueueJobDetail, {
    nullable: true,
    description: "`null` once the job has been removed.",
  })
  public job!: QueueJobDetail | null;
}
