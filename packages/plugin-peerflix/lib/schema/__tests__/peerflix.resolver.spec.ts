import { http, HttpResponse } from "msw";
import assert from "node:assert";
import { expect } from "vitest";

import { it } from "../../__tests__/peerflix.test-context.ts";

it('returns the validation status when calling "peerflixIsValid" query', async ({
  gqlContext,
  gqlServer,
  server,
}) => {
  server.use(
    http.get("**/manifest.json", () =>
      HttpResponse.json({ resources: [{ name: "stream" }] }),
    ),
  );

  const { body } = await gqlServer.executeOperation(
    {
      query: `
        query PeerflixIsValid {
          peerflixIsValid
        }
      `,
    },
    { contextValue: gqlContext },
  );

  assert.ok(body.kind === "single");

  expect(body.singleResult.errors).toBeUndefined();
  expect(body.singleResult.data?.["peerflixIsValid"]).toBe(true);
});
