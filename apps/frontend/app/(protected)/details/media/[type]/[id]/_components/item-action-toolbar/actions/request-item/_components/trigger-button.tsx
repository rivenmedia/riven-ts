import { Button } from "#components/_ui/button.tsx";

import type { ComponentProps } from "react";

interface TriggerButtonProps extends ComponentProps<typeof Button> {
  label: string;
}

export function TriggerButton({ label, ...props }: TriggerButtonProps) {
  return (
    <Button
      type="button"
      size="default"
      variant="default"
      className="
        border border-primary/50 bg-transparent px-4 text-primary
        hover:border-primary hover:bg-primary/10 hover:text-primary
      "
      {...props}
    >
      {label}
    </Button>
  );
}
