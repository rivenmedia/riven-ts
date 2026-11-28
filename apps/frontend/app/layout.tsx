import "#lib/styles/themes/all.css";
import "#lib/styles/globals.css";
import { Providers } from "#components/providers.tsx";

import { fontMono, fontSansSerif, fontSerif } from "./fonts.ts";

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Riven",
  description: "Riven",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`
        h-full antialiased
        ${fontSansSerif.variable}
        ${fontMono.variable}
        ${fontSerif.variable}
      `}
      suppressHydrationWarning
    >
      <head />
      <body className="flex min-h-full flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
