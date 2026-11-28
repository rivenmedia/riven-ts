"use client";

import { cn } from "cn";
import { ArrowLeft, Home, RotateCcw, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { fly } from "#components/_animations/fly.ts";
import { Badge } from "#components/_ui/badge.tsx";
import { Button } from "#components/_ui/button.tsx";

import type { ErrorInfo } from "next/error";

/**
 * App-wide error page that works out the HTTP status from the error and shows a
 * matching title, detail and retry action.
 */
export default function GlobalErrorPage({ retry, error }: ErrorInfo) {
  // oxlint-disable-next-line unicorn/prefer-global-this
  const isBrowser = typeof window !== "undefined";
  const message =
    (error instanceof Error && error.message) || "Something went wrong";
  const statusCode = Math.trunc(
    Number(/status code (\d+)/iu.exec(message)?.[1] ?? "500"),
  );

  function getMetadata() {
    switch (statusCode) {
      case 400: {
        return {
          title: "Bad request",
          detail: "The URL contains a value Riven cannot use.",
        };
      }
      case 401:
      case 403: {
        return {
          title: "Access denied",
          detail: "Your account does not have permission to view this page.",
        };
      }
      case 404: {
        return {
          title: "Page not found",
          detail: "The page or metadata record could not be found.",
        };
      }
    }

    if (statusCode >= 500) {
      return {
        title: "The backend hit turbulence",
        detail:
          "Riven could not finish this request. Try again, or check the backend logs if it keeps happening.",
      };
    }

    return {
      title: "Unable to load page",
      detail: "Riven could not finish this request.",
    };
  }

  const { title, detail } = getMetadata();

  return (
    <div
      className="
        relative isolate flex min-h-[calc(100vh-4rem)] items-center
        overflow-hidden px-4 py-16
        md:px-10
      "
    >
      <div
        className="
          absolute inset-0 -z-10 animate-in duration-500 ease-[easeOutCubic]
          fade-in
          starting:opacity-50
        "
      >
        <div className="absolute inset-0 bg-background" />
        <div
          className="
            absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent
            via-primary/50 to-transparent
          "
        />
        <div
          className="
            absolute top-1/4 left-1/2 size-80 -translate-x-1/2 rounded-full
            bg-primary/10 blur-[110px]
          "
        />
        <div
          className="
            absolute right-0 bottom-0 size-72 rounded-full bg-accent/10
            blur-[120px]
          "
        />
      </div>

      <section
        className={cn(
          "mx-auto flex w-full max-w-4xl flex-col gap-8 animation-duration-450",
          fly,
        )}
      >
        <div className="flex flex-col gap-5">
          <Badge
            variant="outline"
            className="
              w-fit border-primary/30 bg-primary/10 px-3 py-1 font-mono text-xs
              text-primary
            "
          >
            <TriangleAlert className="size-3" />
            Error
          </Badge>

          <div
            className="
              font-mono text-[8rem] leading-none font-bold text-foreground/90
              sm:text-[10rem]
            "
          >
            {statusCode}
          </div>

          <div>
            <h1
              className="
                font-heading text-4xl font-black tracking-tight text-foreground
                sm:text-5xl
                lg:text-6xl
              "
            >
              {title}
            </h1>
            <div className="mt-3 h-1 w-16 rounded-full bg-primary" />
          </div>

          <div className="max-w-2xl space-y-3">
            <p
              className="
                text-base/7 text-muted-foreground
                md:text-lg
              "
            >
              {detail}
            </p>
            {message && message !== detail && (
              <p
                className="
                  rounded-lg border border-border/50 bg-muted/20 px-4 py-3
                  font-mono text-xs/5 text-muted-foreground
                "
              >
                {message}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              globalThis.history.back();
            }}
            disabled={!isBrowser}
            type="button"
          >
            <ArrowLeft />
            Back
          </Button>
          <Button asChild variant="outline" type="button">
            <Link href="/">
              <Home />
              Home
            </Link>
          </Button>
          <Button
            variant="ghost"
            onClick={retry}
            disabled={!isBrowser}
            type="button"
          >
            <RotateCcw />
            Retry
          </Button>
        </div>
      </section>
    </div>
  );
}
