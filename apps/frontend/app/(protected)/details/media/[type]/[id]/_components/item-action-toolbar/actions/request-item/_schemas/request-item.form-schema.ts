import { PreferredResolution } from "@repo/util-plugin-sdk/schemas/media/preferred-resolution";

import { z } from "zod";

export const RequestItemFormSchema = z.object({
  preferredResolution: PreferredResolution.nullish(),
  requestedSeasons: z
    .partialRecord(z.string(), z.boolean().optional())
    .refine((seasons) => Object.values(seasons).some(Boolean))
    .optional(),
});

export type RequestItemFormValues = z.infer<typeof RequestItemFormSchema>;
