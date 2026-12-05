import { Field, ObjectType } from "type-graphql";

@ObjectType({ description: "A JSON value, formatted and capped at 100 KB." })
export class JobJson {
  @Field()
  public text!: string;

  @Field()
  public truncated!: boolean;
}
