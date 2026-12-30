import { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies";

import { isUnavailableCookieStoreError } from "#lib/utils/is-unavailable-cookie-store-error.ts";

import type { BetterAuthClientPlugin } from "better-auth";

/** The first value of a header that proxies may have appended to */
const firstValue = (value: string | null) => value?.split(",")[0]?.trim();

const connectionHeaders = [
  "connection",
  "expect",
  "http2-settings",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];

/** Returns the origin the browser addressed the incoming request to */
function getAddressedOrigin(headers: Pick<Headers, "get">) {
  const host =
    firstValue(headers.get("x-forwarded-host")) ?? headers.get("host");

  if (!host) {
    return null;
  }

  const protocol = firstValue(headers.get("x-forwarded-proto")) ?? "http";

  return `${protocol}://${host}`;
}

async function setResponseCookies(
  parsedCookies: ReturnType<typeof parseSetCookieHeader>,
) {
  const { cookies } = await import("next/headers");
  const cookieStore = await cookies();

  for (const [key, value] of parsedCookies) {
    if (!key) {
      continue;
    }

    try {
      cookieStore.set(key, value.value, toCookieOptions(value));
    } catch {
      continue;
    }
  }
}

/**
 * Custom Better Auth plugin to handle Next.js cookies in server-side requests and responses.
 *
 * This plugin ensures that cookies are correctly forwarded from the client to the server and vice versa,
 * maintaining session integrity across requests.
 */
export const nextCookiesClientPlugin = {
  id: "next-cookies-request",
  fetchPlugins: [
    {
      id: "next-cookies-request-plugin",
      name: "next-cookies-request-plugin",
      hooks: {
        async onRequest(ctx) {
          // oxlint-disable-next-line unicorn/prefer-global-this
          if (typeof window === "undefined") {
            const { cookies, headers } = await import("next/headers");
            const headersStore = await headers();
            const cookieStore = await cookies();
            const excludedHeaders = new Set([
              "content-length",
              "content-type",
              "cookie",
              ...connectionHeaders,
            ]);

            // Forward request headers to the Better Auth client request
            for (const [header, value] of headersStore) {
              if (excludedHeaders.has(header.toLowerCase())) {
                continue;
              }

              ctx.headers.set(header, value);
            }

            // Top-level navigations (e.g. a hard refresh) carry no Origin or Referer, which
            // Better Auth's CSRF check rejects for cookie-authenticated POSTs.
            // Riven trusts the origin the browser addressed, as forwarded in the headers above.
            if (!ctx.headers.has("origin")) {
              ctx.headers.set(
                "origin",
                getAddressedOrigin(headersStore) ?? new URL(ctx.url).origin,
              );
            }

            ctx.headers.set("cookie", cookieStore.toString());
          }
        },
        async onSuccess(ctx) {
          // oxlint-disable-next-line unicorn/prefer-global-this
          if (typeof window !== "undefined") {
            return;
          }

          const setCookies = ctx.response.headers.get("set-cookie");

          if (!setCookies) {
            return;
          }

          const parsedCookies = parseSetCookieHeader(setCookies);

          try {
            await setResponseCookies(parsedCookies);
          } catch (error) {
            if (isUnavailableCookieStoreError(error)) {
              return;
            }

            throw error;
          }
        },
      },
    },
  ],
} satisfies BetterAuthClientPlugin;
