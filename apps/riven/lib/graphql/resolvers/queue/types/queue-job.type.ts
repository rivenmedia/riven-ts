import { MediaItemUnion } from "@repo/util-plugin-sdk/dto/unions/media-item.union";

import { Field, Float, ID, Int, ObjectType } from "type-graphql";

import { JobDelayReason } from "./enums/job-delay-reason.enum.ts";
import { JobState } from "./enums/job-state.enum.ts";
import { JobChildren } from "./job-children.type.ts";
import { JobParent } from "./job-parent.type.ts";

import type { MediaItem } from "@repo/util-plugin-sdk/dto/entities";

@ObjectType()
export class QueueJob {
  @Field(() => ID)
  public id!: string;

  @Field({ description: "The BullMQ job name." })
  public name!: string;

  @Field()
  public queueName!: string;

  @Field(() => JobState)
  public state!: JobState;

  @Field(() => MediaItemUnion, { nullable: true })
  public mediaItem?: MediaItem | null;

  @Field(() => Int)
  public attemptsMade!: number;

  @Field(() => Int)
  public maxAttempts!: number;

  @Field(() => Date)
  public createdAt!: Date;

  @Field(() => Date, { nullable: true })
  public processedAt?: Date | undefined;

  @Field(() => Date, { nullable: true })
  public finishedAt?: Date | undefined;

  @Field(() => Date, { nullable: true, description: "Delayed jobs only." })
  public runAt?: Date | undefined;

  @Field(() => JobDelayReason, {
    nullable: true,
    description: "Delayed jobs only.",
  })
  public delayReason?: JobDelayReason | undefined;

  @Field(() => Float, {
    nullable: true,
    description: "0-100. Set only when the job has reported progress.",
  })
  public progress?: number | undefined;

  @Field(() => String, { nullable: true, description: "Failed jobs only." })
  public failedReason?: string | undefined;

  @Field(() => JobChildren, {
    nullable: true,
    description: "Waiting-children jobs only.",
  })
  public children?: JobChildren | undefined;

  @Field(() => JobParent, {
    nullable: true,
    description: "Set for every job inside a flow.",
  })
  public parent?: JobParent | undefined;
}
