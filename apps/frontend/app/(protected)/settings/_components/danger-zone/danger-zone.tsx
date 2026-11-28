import { ResetLibraryDialog } from "./_components/reset-library-dialog";

/**
 * Settings section for destructive actions, such as resetting the library,
 * behind a confirmation dialog.
 */
export function DangerZone() {
  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-destructive">
            Danger zone
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Destructive actions. These cannot be undone.
          </p>
        </div>
        <div
          className="
            flex flex-col gap-3 rounded-lg border border-destructive/30 p-4
            sm:flex-row sm:items-center sm:justify-between
          "
        >
          <div className="space-y-1">
            <p className="font-medium">Reset library</p>
            <p className="text-sm text-muted-foreground">
              Removes all media items, streams, downloads and requests. Your
              settings, plugin configuration and ranking profiles are preserved.
              Files already on disk are not deleted.
            </p>
          </div>
          <ResetLibraryDialog />
        </div>
      </section>
    </div>
  );
}
