import { Field, ID, ObjectType } from "type-graphql";

@ObjectType()
export class JobParent {
  @Field(() => ID)
  public id!: string;

  @Field()
  public queueName!: string;
}
