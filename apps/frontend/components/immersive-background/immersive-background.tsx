/** Decorative gradient layers rendered behind page content. */
export function ImmersiveBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 z-[-1]">
      <div
        className="
          absolute inset-0 bg-linear-to-b from-zinc-900 via-zinc-950 to-black
        "
      />
      <div
        className="
          absolute top-[-20%] left-[-10%] size-150 rounded-full bg-primary/5
          blur-[120px]
        "
      />
      <div
        className="
          absolute right-[-5%] bottom-[-10%] size-125 rounded-full bg-blue-500/5
          blur-[100px]
        "
      />
    </div>
  );
}
