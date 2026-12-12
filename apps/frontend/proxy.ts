import { NextResponse } from "next/server";

import { GET_INSTANCE_SETUP_REQUIRED } from "#app/_queries/get-instance-setup-required.query.ts";
import { privateEnvironment } from "#environment/private-environment.schema.ts";
import { authClient } from "#lib/auth/client.ts";
import { getClient } from "#lib/graphql/client.ts";

import type { AppRoutes, RedirectRoutes } from "./.next/types/routes";
import type { NextRequest, ProxyConfig } from "next/server";

const paths = {
  login: "/login",
  home: "/",
  instanceSetup: "/setup",
} as const satisfies Record<string, AppRoutes | RedirectRoutes>;

export async function proxy(request: NextRequest) {
  if (
    request.nextUrl.pathname === "/graphql" ||
    request.nextUrl.pathname.startsWith("/api/auth")
  ) {
    const rewriteUrl = new URL(
      request.nextUrl.pathname,
      privateEnvironment.BACKEND_URL,
    );

    rewriteUrl.search = request.nextUrl.search;

    return NextResponse.rewrite(rewriteUrl);
  }

  const { data: session } = await authClient.getSession();

  if (!session && request.nextUrl.pathname !== paths.login) {
    return NextResponse.redirect(new URL(paths.login, request.url));
  } else if (session && request.nextUrl.pathname === paths.login) {
    return NextResponse.redirect(new URL(paths.home, request.url));
  } else if (session?.user.role === "admin") {
    const { data } = await getClient().query({
      query: GET_INSTANCE_SETUP_REQUIRED,
    });

    if (
      !request.nextUrl.pathname.startsWith(paths.instanceSetup) &&
      data?.instanceStatus.setupRequired
    ) {
      return NextResponse.redirect(new URL(paths.instanceSetup, request.url));
    } else if (
      request.nextUrl.pathname.startsWith(paths.instanceSetup) &&
      !data?.instanceStatus.setupRequired
    ) {
      return NextResponse.redirect(new URL(paths.home, request.url));
    }
  }

  return NextResponse.next();
}

export const config: ProxyConfig = {
  matcher: [
    // `mockServiceWorker.js` is the mocks' service worker script, which the browser can't follow through a redirect
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|mockServiceWorker.js).*)",
  ],
};
