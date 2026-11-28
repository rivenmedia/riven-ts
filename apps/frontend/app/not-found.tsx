"use client";

import { ArrowLeft, Home, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { Badge } from "#components/_ui/badge.tsx";
import { Button } from "#components/_ui/button.tsx";

export default function NotFoundPage() {
  return (
    <div
      className="
        relative isolate flex min-h-[calc(100vh-4rem)] items-center
        overflow-hidden px-4 py-16
        md:px-10
      "
    >
      <section className="mx-auto flex w-full max-w-4xl flex-col gap-8">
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
              font-heading text-[8rem] leading-none font-bold text-foreground/90
              sm:text-[10rem]
            "
          >
            404
          </div>

          <div>
            <h1
              className="
                font-heading text-4xl font-black tracking-tight text-foreground
                sm:text-5xl
                lg:text-6xl
              "
            >
              Page not found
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
              The page or resource you are looking for could not be found.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              globalThis.window.history.back();
            }}
          >
            <ArrowLeft />
            Back
          </Button>
          <Button asChild variant="outline">
            <Link href="/">
              <Home />
              Home
            </Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
