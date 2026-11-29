/** How many times the graphql-ws client retries a dropped connection before it gives up. */
export const maxReconnectAttempts = 5;

export interface LiveConnectionState {
  status: "connecting" | "connected" | "disconnected";
  /** The retries since the last successful connection. */
  reconnectAttempts: number;
  maxReconnectAttempts: number;
}

export type ConnectionEvent =
  | { type: "connecting" }
  | { type: "connected" }
  | { type: "closed"; willRetry: boolean }
  | { type: "connect-grace-expired" };

/**
 * The state while no socket is open, which is also the server render's state.
 *
 * A lazy client only opens a socket while something is subscribed, so having no socket isn't a disconnection. A first
 * connection, or a reopen after a clean close, reads as connected too, for a while (see `createConnectionStore`).
 */
export const idleConnectionState: LiveConnectionState = {
  status: "connected",
  reconnectAttempts: 0,
  maxReconnectAttempts,
};

/**
 * Applies a graphql-ws connection event.
 *
 * A `connecting` event here is always a retry. A fresh connection starts again from `idleConnectionState`.
 */
export function connectionReducer(
  state: LiveConnectionState,
  event: ConnectionEvent,
  // Annotated so the statuses stay literal types rather than widening to `string`
): LiveConnectionState {
  switch (event.type) {
    case "connecting": {
      return {
        ...state,
        status: "connecting",
        reconnectAttempts: Math.min(
          state.reconnectAttempts + 1,
          state.maxReconnectAttempts,
        ),
      };
    }
    case "connected": {
      return { ...state, status: "connected", reconnectAttempts: 0 };
    }
    case "closed": {
      return {
        ...state,
        status: event.willRetry ? "connecting" : "disconnected",
      };
    }
    case "connect-grace-expired": {
      return { ...state, status: "connecting" };
    }
  }
}
