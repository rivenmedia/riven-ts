import { HttpResponse, http } from "msw/http";
import { expect } from "vitest";

import { it } from "../../__tests__/peerflix.test-context.ts";
import { PeerflixAPI } from "../peerflix.datasource.ts";

it("returns true when the manifest exposes the stream resource", async ({
  server,
  dataSourceMap,
}) => {
  server.use(
    http.get("**/manifest.json", () =>
      HttpResponse.json({
        resources: [{ name: "stream", types: ["movie", "series"] }],
      }),
    ),
  );

  const api = dataSourceMap.get(PeerflixAPI);

  await expect(api.validate()).resolves.toBe(true);
});

it("returns false when the manifest has no stream resource", async ({
  server,
  dataSourceMap,
}) => {
  server.use(
    http.get("**/manifest.json", () =>
      HttpResponse.json({ resources: [{ name: "catalog" }] }),
    ),
  );

  const api = dataSourceMap.get(PeerflixAPI);

  await expect(api.validate()).resolves.toBe(false);
});

it("returns false when the manifest request fails", async ({
  server,
  dataSourceMap,
}) => {
  server.use(
    http.get("**/manifest.json", () =>
      HttpResponse.json(null, { status: 500 }),
    ),
  );

  const api = dataSourceMap.get(PeerflixAPI);

  await expect(api.validate()).resolves.toBe(false);
});
