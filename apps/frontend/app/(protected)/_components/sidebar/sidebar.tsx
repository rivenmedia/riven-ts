import { cn } from "cn";
import { Mountain } from "lucide-react";
import Link from "next/link";

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "#components/_ui/avatar.tsx";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "#components/_ui/tooltip.tsx";
import { NotificationCenter } from "#components/notification-center/notification-center.tsx";
import { ThemeSwitcher } from "#components/theme-switcher/theme-switcher.tsx";
import { isFeatureEnabled } from "#lib/enabled-features.ts";
import { getInitials } from "#lib/utils.ts";

import { LogOutButton } from "./_components/log-out-button.tsx";

import type { User } from "#lib/auth/types.ts";
import type { ComponentProps, ReactNode } from "react";

export interface SidebarItem {
  hidden?: boolean;
  href: Extract<ComponentProps<typeof Link>["href"], string>;
  icon: ReactNode;
  label: string;
}

interface SidebarProps {
  currentPath: string;
  items: readonly SidebarItem[];
  user: User | undefined;
}

/**
 * Desktop icon sidebar with tooltipped main navigation links and the user menu.
 */
export function Sidebar({ currentPath, items, user }: SidebarProps) {
  return (
    <aside
      className="
        top-0 left-0 z-50 hidden h-screen w-14 flex-col items-center border-r
        border-white/5 bg-background/40 backdrop-blur-md
        md:flex
      "
    >
      <div className="flex h-18 w-full items-center justify-center">
        <div className="flex items-center justify-center text-primary">
          <Mountain className="size-5" />
        </div>
      </div>
      <nav
        className="mt-4 flex flex-col items-center gap-3.5"
        aria-label="Main Navigation"
      >
        {items.map((item) => {
          if (item.hidden) {
            return null;
          }

          const isCurrentPath = currentPath === item.href;

          return (
            <Tooltip key={item.href}>
              <TooltipTrigger asChild>
                <Link
                  href={item.href}
                  className={cn(
                    `
                      group relative flex size-10 items-center justify-center
                      rounded-md transition-colors
                      hover:bg-accent/80
                      [&_svg]:size-5
                    `,
                    isCurrentPath ? "bg-accent" : "",
                  )}
                  aria-label={item.label}
                  aria-current={isCurrentPath ? "page" : undefined}
                >
                  {item.icon}
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right">
                <p>{item.label}</p>
              </TooltipContent>
            </Tooltip>
          );
        })}
      </nav>

      <div className="mt-auto flex flex-col items-center gap-3.5 pb-4">
        {isFeatureEnabled("notificationCentre") && (
          <NotificationCenter
            buttonProps={{
              variant: "ghost",
              className:
                "hover:bg-accent/80 group rounded-md transition-colors",
            }}
            popoverProps={{
              side: "right",
              align: "end",
            }}
          />
        )}
        <ThemeSwitcher />
        {user ? (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  href="/profile"
                  className="cursor-pointer"
                  aria-label="Profile"
                >
                  <Avatar>
                    {user.image && (
                      <AvatarImage src={user.image} alt={user.name} />
                    )}
                    <AvatarFallback
                      className="
                      bg-primary text-primary-foreground
                    "
                    >
                      {getInitials(user.name)}
                    </AvatarFallback>
                  </Avatar>
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right">
                <p className="font-medium">{user.name}</p>
              </TooltipContent>
            </Tooltip>
            <LogOutButton />
          </>
        ) : (
          <Link aria-label="Login" className="cursor-pointer" href="/login">
            <Avatar>
              <AvatarFallback className="bg-primary text-primary-foreground">
                {getInitials("Guest")}
              </AvatarFallback>
            </Avatar>
          </Link>
        )}
      </div>
    </aside>
  );
}
