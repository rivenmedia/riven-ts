import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "#components/_ui/card.tsx";

/**
 * First setup step explaining what Riven does and what the setup will cover.
 */
export function SetupWelcomeStep() {
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-8">
      <div className="space-y-6">
        <div>
          <h2
            className="
              text-2xl font-semibold tracking-tight
              md:text-3xl
            "
          >
            What Riven does
          </h2>
          <p
            className="
              mt-2 text-sm text-muted-foreground
              md:text-base
            "
          >
            Riven ties your media server, scrapers, metadata providers, and
            request services into one workflow so new media can be found,
            matched, and delivered with the defaults you choose.
          </p>
        </div>
        <Card className="gap-6 rounded-3xl p-6 text-base">
          <CardHeader className="p-0">
            <CardTitle className="font-semibold">
              This setup will walk you through
            </CardTitle>
          </CardHeader>
          <CardContent
            className="
              grid gap-4 p-0
              md:grid-cols-3
            "
          >
            <div className="space-y-1">
              <p className="font-medium">Media server</p>
              <p className="text-sm text-muted-foreground">
                Choose where finished media should appear.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-medium">Sources and services</p>
              <p className="text-sm text-muted-foreground">
                Connect the scrapers, metadata, and request tools you actually
                use.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-medium">Defaults</p>
              <p className="text-sm text-muted-foreground">
                Pick profiles and instance preferences for how Riven should
                behave.
              </p>
            </div>
          </CardContent>
        </Card>
        <p className="text-sm text-muted-foreground">
          Core boot variables like backend, database, and auth are still
          configured outside the app.
        </p>
      </div>
    </div>
  );
}
