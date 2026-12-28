"use client";

import { PreferredResolution } from "@repo/util-plugin-sdk/schemas/media/preferred-resolution";

import { zodResolver } from "@hookform/resolvers/zod";
import { useHookFormAction } from "@next-safe-action/adapter-react-hook-form/hooks";
import { useId } from "react";
import { FormProvider, useController } from "react-hook-form";
import { toast } from "sonner";

import { Label } from "#components/_ui/label.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#components/_ui/select.tsx";
import { logger } from "#lib/logger.ts";

import { BaseItemAction } from "../_components/base-item-action";
import { useActionDialog } from "../_hooks/use-action-dialog";
import { requestItem } from "./_actions/request-item.action";
import { SeasonSelector } from "./_components/season-selector";
import { TriggerButton } from "./_components/trigger-button";
import { RequestItemFormSchema } from "./_schemas/request-item.form-schema";

import type { BaseItemActionProps } from "../_components/base-item-action";
import type { ExternalIds } from "./_schemas/external-ids.schema";
import type { ComponentProps } from "react";

type RequestItemActionProps = Pick<BaseItemActionProps, "title"> & {
  externalIds: ExternalIds;
} & (
    | {
        seasons?: never;
        requestedSeasons?: never;
        existingPreferredResolution?: never;
      }
    | {
        seasons: ComponentProps<typeof SeasonSelector>["seasons"] | null;
        requestedSeasons: Set<number>;
        existingPreferredResolution: string | null | undefined;
      }
  );

export function RequestItemAction({
  title,
  externalIds,
  seasons,
  requestedSeasons,
  existingPreferredResolution,
}: RequestItemActionProps) {
  const resolutionId = useId();
  const requestMore = Boolean(requestedSeasons?.size);
  const { isOpen, setIsOpen, callbacks } = useActionDialog({
    onSuccess() {
      toast.success("Request successful!");
    },
    onError() {
      toast.error("Request failed!");
    },
  });

  const { action, form, handleSubmitWithAction } = useHookFormAction(
    requestItem.bind(null, externalIds),
    zodResolver(RequestItemFormSchema),
    {
      formProps: {
        defaultValues: {
          preferredResolution: null,
          requestedSeasons: requestedSeasons ? {} : undefined,
        },
      },
      actionProps: callbacks,
    },
  );

  const { field } = useController({
    name: "preferredResolution",
    control: form.control,
  });

  if (seasons === null) {
    logger.warn("RequestItemAction expected seasons for a show");

    return null;
  }

  return (
    <BaseItemAction
      open={isOpen}
      onOpenChange={(open) => {
        if (open) {
          form.reset();
        }

        setIsOpen(open);
      }}
      isExecuting={action.isExecuting}
      onSubmit={(event) => void handleSubmitWithAction(event)}
      title={`Requesting "${title}"`}
      description={
        seasons
          ? "Choose the seasons you want to request."
          : "This request will be approved automatically."
      }
      slots={{
        triggerButton: (
          <TriggerButton label={requestMore ? "Request more" : "Request"} />
        ),
        content: (
          <div className="my-4 space-y-2">
            {requestMore ? (
              <p className="text-sm">
                Preferred resolution:{" "}
                {existingPreferredResolution ?? "Automatic"}
              </p>
            ) : (
              <>
                <Label htmlFor={resolutionId}>Preferred resolution</Label>
                <Select
                  value={field.value ?? "auto"}
                  onValueChange={(value) => {
                    field.onChange(value === "auto" ? null : value);
                  }}
                >
                  <SelectTrigger id={resolutionId} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Automatic</SelectItem>
                    {PreferredResolution.options.map((resolution) => (
                      <SelectItem key={resolution} value={resolution}>
                        {resolution}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-sm text-muted-foreground">
                  If your choice is unavailable, Riven will use the best match
                  allowed by your ranking profile.
                </p>
              </>
            )}
            {seasons && (
              <FormProvider {...form}>
                <SeasonSelector
                  seasons={seasons}
                  requestedSeasons={requestedSeasons}
                />
              </FormProvider>
            )}
          </div>
        ),
        submitButtonLabel: seasons ? "Request Selected" : "Request",
      }}
    />
  );
}
