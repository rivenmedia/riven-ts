"use client";

import { cn } from "cn";
import Link from "next/link";
import { useParams } from "next/navigation";

import { Button } from "#components/_ui/button.tsx";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "#components/_ui/card.tsx";
import { Separator } from "#components/_ui/separator.tsx";

import { useSteps } from "./_hooks/use-steps.tsx";
import { SetupQualityStepContainer } from "./_steps/quality-step-container.tsx";
import { SetupReviewStep } from "./_steps/review.tsx";
import { SetupWelcomeStep } from "./_steps/welcome.tsx";

import type { ParamsOf } from "#.next/types/routes.d.ts";
import type { Step } from "./_hooks/use-steps.tsx";

const steps = [
  {
    id: "welcome",
    component: SetupWelcomeStep,
    label: "Welcome",
    description: "Quick overview before you connect providers.",
  },
  {
    id: "quality",
    component: SetupQualityStepContainer,
    label: "Quality",
    description: "Choose profiles and instance defaults.",
  },
  {
    id: "review",
    component: () => (
      <SetupReviewStep
        blockers={[]}
        enabledProfileCount={0}
        readyToComplete={false}
        validPluginCount={0}
      />
    ),
    label: "Review",
    description: "Check readiness and finish setup.",
  },
] as const satisfies readonly Step[];

type StepProgress = "active" | "completed" | "upcoming";

function getStepProgress(
  isActive: boolean,
  isCompleted: boolean,
): StepProgress {
  if (isActive) {
    return "active";
  }

  return isCompleted ? "completed" : "upcoming";
}

const stepButtonClassNames = {
  active: "border-white/14 bg-white/6 hover:bg-white/6",
  completed: "bg-background/40 hover:bg-background/55 border-white/12",
  upcoming: "bg-background/20 hover:bg-background/30 border-white/10",
} as const satisfies Record<StepProgress, string>;

const stepNumberClassNames = {
  active: "text-foreground border-white/16 bg-white/10",
  completed: "text-foreground border-white/14 bg-white/6",
  upcoming: "text-muted-foreground border-white/10",
} as const satisfies Record<StepProgress, string>;

/**
 * First-run setup wizard route that renders the current step with stepper
 * navigation.
 */
export default function SetupStepPage() {
  const { step } = useParams<ParamsOf<"/setup/[step]">>();

  const {
    activeStep,
    activeStepIndex,
    renderActiveStep,
    renderPreviousButton,
    renderNextButton,
  } = useSteps(steps, step);

  return (
    <>
      <div className="mx-auto mb-5 w-full max-w-5xl overflow-x-auto pb-2">
        <div
          className="
            flex min-w-max items-center justify-start gap-0 px-1
            md:justify-center
          "
        >
          {steps.map(({ id, label }, index) => (
            <Button
              asChild
              key={label}
              type="button"
              variant="ghost"
              className={cn(
                `
                  group relative h-auto min-w-28 justify-start gap-2
                  rounded-none border p-3 text-left
                  first:rounded-l-xl first:border-r-0
                  last:rounded-r-xl
                  sm:min-w-33
                `,
                stepButtonClassNames[
                  getStepProgress(id === step, index < activeStepIndex)
                ],
              )}
            >
              <Link href={`/setup/${id}`}>
                <span
                  className={cn(
                    `
                      flex size-7 items-center justify-center rounded-full
                      border text-[11px] font-semibold
                    `,
                    stepNumberClassNames[
                      getStepProgress(
                        index === activeStepIndex,
                        index < activeStepIndex,
                      )
                    ],
                  )}
                >
                  {index + 1}
                </span>
                <span className="truncate pr-1 text-sm font-medium">
                  {label}
                </span>
              </Link>
            </Button>
          ))}
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col">
        <Card
          className="
            flex min-h-0 flex-1 rounded-3xl border border-border/40 bg-card/90
            py-0 shadow-lg
          "
        >
          <CardHeader
            className="
              p-5
              sm:px-6
              md:px-10 md:py-6
            "
          >
            <div className="max-w-3xl">
              <h2
                className="
                  text-3xl font-semibold tracking-tight
                  md:text-4xl
                "
              >
                {activeStep.label}
              </h2>
              <p
                className="
                  mt-2 text-sm text-muted-foreground
                  md:text-base
                "
              >
                {activeStep.description}
              </p>
            </div>
          </CardHeader>
          <Separator className="opacity-60" />
          <CardContent
            className="
              min-h-0 flex-1 px-5 py-6
              sm:px-6
              md:p-10
            "
          >
            {renderActiveStep()}
          </CardContent>
          <Separator className="opacity-60" />
          <CardFooter
            className="
              px-5 py-4
              sm:px-6
              md:px-10 md:py-5
            "
          >
            <div
              className="
                flex w-full flex-col gap-3
                sm:flex-row sm:items-center sm:justify-between
              "
            >
              {renderPreviousButton()}
              {renderNextButton()}
            </div>
          </CardFooter>
        </Card>
      </div>
    </>
  );
}
