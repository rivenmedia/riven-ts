import { Field, ID, ObjectType } from "type-graphql";

@ObjectType({ description: "A job that an action refused or failed on." })
export class JobBatchFailure {
  @Field(() => ID)
  public id!: string;

  @Field()
  public reason!: string;
}
