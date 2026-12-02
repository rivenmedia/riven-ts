import { ws } from "msw/ws";

import type { AnyHandler } from "msw";

interface GraphQLWsMessage {
  id?: string;
  type: string;
  payload?: { operationName?: string };
}

/**
 * Tracks the browser's active GraphQL subscriptions to `operationName`, from the frames it sends over its WebSocket.
 * Riven doesn't replay a state change to a subscription that starts after it, so a test waits for one to be active.
 *
 * Subscriptions start when the page's WebSocket connects, so this must be called before the page loads.
 *
 * @returns The IDs of the active subscriptions
 */
export const trackSubscriptions = (
  network: { use: (...handlers: AnyHandler[]) => void },
  operationName: string,
) => {
  const activeIds = new Set<string>();

  network.use(
    ws.link("/graphql").addEventListener("connection", ({ client }) => {
      // A socket that closes ends its subscriptions, without completing them
      const connectionIds = new Set<string>();

      client.addEventListener("message", ({ data }) => {
        if (typeof data !== "string") {
          return;
        }

        const { id, type, payload } = JSON.parse(data) as GraphQLWsMessage;

        if (!id) {
          return;
        }

        if (type === "subscribe" && payload?.operationName === operationName) {
          activeIds.add(id);
          connectionIds.add(id);
        } else if (type === "complete") {
          activeIds.delete(id);
          connectionIds.delete(id);
        }
      });

      client.addEventListener("close", () => {
        for (const id of connectionIds) {
          activeIds.delete(id);
        }
      });
    }),
  );

  return activeIds;
};
