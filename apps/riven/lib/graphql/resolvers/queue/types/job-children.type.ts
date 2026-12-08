import { Field, Int, ObjectType } from "type-graphql";

@ObjectType()
export class JobChildren {
  @Field(() => Int)
  public completed!: number;

  @Field(() => Int)
  public total!: number;
}
