import { Field, ObjectType } from "type-graphql";

import { MetricsRetention } from "./enums/metrics-retention.enum.ts";
import { ThroughputRange } from "./enums/throughput-range.enum.ts";
import { ThroughputSlot } from "./throughput-slot.type.ts";

@ObjectType({
  description: "The jobs that finished in a time range, in equal slots.",
})
export class QueueThroughput {
  @Field(() => ThroughputRange, {
    description:
      "The range of the slots: the requested range if the retention covers it, otherwise the longest range it covers.",
  })
  public range!: ThroughputRange;

  @Field(() => [ThroughputRange], {
    description: "The ranges the retention covers, shortest first.",
  })
  public availableRanges!: ThroughputRange[];

  @Field(() => MetricsRetention.enum, {
    description: "How long the running workers keep job metrics.",
  })
  public retention!: MetricsRetention;

  @Field(() => Date, {
    nullable: true,
    description:
      "The start of the oldest recorded minute, or `null` when nothing is recorded.",
  })
  public recordingSince!: Date | null;

  @Field(() => [ThroughputSlot], {
    description: "The slots of the range, oldest first.",
  })
  public slots!: ThroughputSlot[];
}
