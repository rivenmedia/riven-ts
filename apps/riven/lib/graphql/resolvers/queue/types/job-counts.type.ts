import { Field, Int, ObjectType } from "type-graphql";

@ObjectType({ description: "The number of jobs in each state of a queue." })
export class JobCounts {
  @Field(() => Int)
  public waiting!: number;

  @Field(() => Int)
  public prioritized!: number;

  @Field(() => Int)
  public waitingChildren!: number;

  @Field(() => Int)
  public active!: number;

  @Field(() => Int)
  public delayed!: number;

  @Field(() => Int)
  public failed!: number;

  @Field(() => Int)
  public completed!: number;

  @Field(() => Int)
  public paused!: number;
}
