import { Field, ObjectType } from "type-graphql";

@ObjectType({
  description:
    "Sent to a live queue page when Redis can't be read. The first successful poll afterwards sends a full snapshot.",
})
export class QueueBackendUnavailable {
  @Field()
  public reason!: string;
}
