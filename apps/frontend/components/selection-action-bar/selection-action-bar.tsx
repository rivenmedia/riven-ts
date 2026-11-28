import { cn } from "cn";
import { X, LoaderCircle } from "lucide-react";
import { startTransition, ViewTransition } from "react";

import { Button } from "#components/_ui/button.tsx";

import type { ComponentType, SVGProps } from "react";

export interface SelectionAction {
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  handleClick: () => void;
  variant?: "default" | "destructive";
}

export interface SelectionActionBarProps {
  count: number;
  actions: [SelectionAction, ...SelectionAction[]];
  disabled?: boolean;
  onClear: () => void;
}

/**
 * Floating bar showing how many items are selected, with bulk actions and a
 * clear button.
 */
export function SelectionActionBar({
  actions,
  count,
  onClear,
  disabled,
}: SelectionActionBarProps) {
  return (
    <ViewTransition enter="slide-in" exit="slide-out" default="none">
      <div
        className="
          fixed bottom-8 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2
          rounded-3xl border border-white/10 bg-zinc-900/80 p-2 pl-4 shadow-2xl
          backdrop-blur-xl
        "
      >
        <div className="mr-4 flex items-center gap-3">
          <div
            className="
              flex size-8 items-center justify-center rounded-xl bg-primary/20
              text-sm font-bold text-primary
            "
          >
            {count}
          </div>
          <span className="text-sm font-medium text-zinc-300">Selected</span>
        </div>
        <div className="mx-1 h-8 w-px bg-white/10" />
        <div className="flex items-center gap-1">
          {actions.map((action) => (
            <Button
              key={action.label}
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={action.handleClick}
              className={cn(
                "h-9 gap-2 rounded-xl px-3 transition-all",
                action.variant === "destructive"
                  ? "hover:bg-red-500/20 hover:text-red-400"
                  : "hover:bg-white/10",
              )}
              type="button"
            >
              {disabled ? (
                <LoaderCircle className="size-3.5 animate-spin" />
              ) : (
                <action.icon className="size-3.5" />
              )}
              {action.label}
            </Button>
          ))}
          <div className="mx-1 h-8 w-px bg-white/10" />
          <Button
            variant="ghost"
            size="icon"
            className="
              size-9 rounded-xl
              hover:bg-white/10
            "
            onClick={() => {
              startTransition(() => {
                onClear();
              });
            }}
            type="button"
            aria-label="Clear selection"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>
    </ViewTransition>
  );
}
