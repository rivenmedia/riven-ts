import { Field, Int, ObjectType } from "type-graphql";

@ObjectType({
  description: "The jobs that finished in one slot of the throughput chart.",
})
export class ThroughputSlot {
  @Field(() => Date, { description: "The start of the slot." })
  public start!: Date;

  @Field(() => Date, {
    description: "The end of the slot, which belongs to the next slot.",
  })
  public end!: Date;

  @Field(() => Int, { description: "The jobs that completed in the slot." })
  public completed!: number;

  @Field(() => Int, {
    description: "The jobs that ran out of attempts in the slot.",
  })
  public failed!: number;

  @Field({
    description:
      "Whether any minute of the slot was recorded. An unrecorded slot has no counts.",
  })
  public recorded!: boolean;
}
