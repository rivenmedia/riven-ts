"use client";

import { usePathname } from "next/navigation";

import { ImmersiveBackground } from "#components/immersive-background/immersive-background.tsx";
import { PageShell } from "#components/page-shell/page-shell.tsx";

import { Header } from "./header.tsx";
import { Sidebar } from "./sidebar/sidebar.tsx";

import type { User } from "#lib/auth/types.ts";
import type { SidebarItem } from "./sidebar/sidebar.tsx";
import type { PropsWithChildren } from "react";

interface PageWrapperProps {
  user: User | undefined;
  userAgentHeader: string | null;
  sidebarItems: readonly SidebarItem[];
}

/**
 * Authenticated app layout combining the sidebar, header, immersive background
 * and main content.
 */
export function PageWrapper({
  children,
  sidebarItems,
  user,
  userAgentHeader,
}: PropsWithChildren<PageWrapperProps>) {
  const pathname = usePathname();

  return (
    <div
      className="
        relative grid h-screen w-screen grid-cols-1 overflow-hidden
        bg-background
        md:grid-cols-[auto_1fr]
      "
    >
      <Sidebar items={sidebarItems} currentPath={pathname} user={user} />
      <Header modifierKey={userAgentHeader?.includes("Mac") ? "⌘" : "⌃"} />
      <PageShell className="z-1">
        <ImmersiveBackground />
        <main>{children}</main>
      </PageShell>
      {/* <MobileNav /> */}
    </div>
  );
}
