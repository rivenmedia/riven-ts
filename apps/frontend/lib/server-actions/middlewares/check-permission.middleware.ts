import {
  ItemPermission,
  SessionPermission,
  UserPermission,
  LibraryPermission,
  InstancePermission,
  QueuePermission,
} from "@repo/util-auth/access-control";
import { atLeastOnePropertyRequired } from "@repo/util-plugin-sdk/validation";

import { createMiddleware } from "next-safe-action";
import z from "zod";

import { authClient } from "#lib/auth/client.ts";

export const PermissionMetadata = z.object({
  permissions: z
    .object({
      item: z.array(ItemPermission),
      user: z.array(UserPermission),
      session: z.array(SessionPermission),
      library: z.array(LibraryPermission),
      instance: z.array(InstancePermission),
      queue: z.array(QueuePermission),
    })
    .partial()
    .refine(atLeastOnePropertyRequired),
});

export type PermissionMetadata = z.infer<typeof PermissionMetadata>;

export const checkPermissionMiddleware = createMiddleware<{
  metadata: PermissionMetadata;
}>().define(async ({ metadata, next }) => {
  const { data } = await authClient.admin.hasPermission({
    permissions: metadata.permissions,
  });

  if (!data?.success) {
    throw new Error("User does not have the required permissions");
  }

  return next();
});
