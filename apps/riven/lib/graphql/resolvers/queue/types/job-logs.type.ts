import { Field, Int, ObjectType } from "type-graphql";

@ObjectType()
export class JobLogs {
  @Field(() => [String], { description: "The last 500 lines." })
  public lines!: string[];

  @Field(() => Int)
  public total!: number;
}
