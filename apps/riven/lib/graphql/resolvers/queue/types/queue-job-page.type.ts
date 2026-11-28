import { Field, Int, ObjectType } from "type-graphql";

import { QueueJob } from "./queue-job.type.ts";

@ObjectType()
export class QueueJobPage {
  @Field(() => [QueueJob])
  public jobs!: QueueJob[];

  @Field(() => Int)
  public page!: number;

  @Field(() => Int)
  public pageCount!: number;

  @Field(() => Int)
  public total!: number;

  @Field(() => Int)
  public pageSize!: number;
}
