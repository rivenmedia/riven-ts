import type { ReactElement } from "react";

export interface BackdropBackgroundProps {
  tone?: "zinc" | "background";
  image: ReactElement;
}

/**
 * Full-bleed blurred backdrop image with gradient overlays, in zinc or
 * background tone.
 */
export function BackdropBackground({
  tone = "zinc",
  image,
}: BackdropBackgroundProps) {
  return (
    <div
      className="
        fixed top-0 left-0 z-0 h-screen w-full transition-opacity duration-1000
      "
    >
      {image}
      <div className="absolute inset-0 bg-background/80 mix-blend-multiply" />
      {tone === "background" ? (
        <>
          <div
            className="
              absolute inset-0 bg-linear-to-t from-background via-background/50
              to-transparent
            "
          />
          <div
            className="
              absolute inset-0 bg-linear-to-b from-background/20 via-transparent
              to-transparent
            "
          />
        </>
      ) : (
        <>
          <div
            className="
              absolute inset-0 bg-linear-to-t from-zinc-950 via-zinc-950/50
              to-transparent
            "
          />
          <div
            className="
              absolute inset-0 bg-linear-to-b from-zinc-950/20 via-transparent
              to-transparent
            "
          />
        </>
      )}
    </div>
  );
}
