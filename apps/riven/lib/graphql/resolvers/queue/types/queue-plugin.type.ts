import { Field, ID, ObjectType } from "type-graphql";

@ObjectType({
  description:
    "The plugin whose hook a plugin queue runs, or whose data source a fetch queue serves.",
})
export class QueuePlugin {
  @Field(() => ID)
  public id!: string;
}
