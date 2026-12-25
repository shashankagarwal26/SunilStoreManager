"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ScrollText,
  Store,
  Tags,
  UserCog,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { logoutAction } from "@/lib/actions/auth";
import { cn } from "@/lib/cn";
import { ROLE_LABELS } from "@/lib/labels";
import type { AuthUser } from "@/lib/types";
import { SubmitButton } from "./SubmitButton";

type NavItem = { href: string; label: string; icon: LucideIcon };

const MAIN_NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/products", label: "Products", icon: Package },
  { href: "/customers", label: "Customers", icon: UsersRound },
  { href: "/pricing", label: "Rate List", icon: Tags },
  { href: "/audit", label: "Audit Log", icon: ScrollText },
];

function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "S"
  );
}

function SidebarContent({ user, pathname }: { user: AuthUser; pathname: string }) {
  const adminNav: NavItem[] = [
    ...(user.role === "owner" ? [{ href: "/users", label: "Users", icon: UserCog }] : []),
    { href: "/account", label: "Account", icon: KeyRound },
  ];

  const renderLink = (item: NavItem) => {
    const active = isActivePath(pathname, item.href);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
          active
            ? "bg-white/10 text-white shadow-sm ring-1 ring-white/10"
            : "text-white/60 hover:bg-white/5 hover:text-white",
        )}
      >
        <Icon
          className={cn(
            "size-[18px] shrink-0 transition",
            active ? "text-saffron-300" : "text-white/45 group-hover:text-white/80",
          )}
          aria-hidden="true"
        />
        {item.label}
      </Link>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <Link
        href="/dashboard"
        className="flex items-center gap-3 rounded-2xl px-1 py-1 outline-none focus-visible:ring-4 focus-visible:ring-saffron-400/40"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-saffron-300 to-saffron-500 text-brand-950 shadow-lg shadow-black/20">
          <Store className="size-6" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-bold leading-tight text-white">
            Sunil Store Manager
          </span>
          <span className="mt-0.5 block truncate text-xs text-white/50">
            Sunil Provision Store · Jhansi
          </span>
        </span>
      </Link>

      <nav className="mt-7 flex-1 space-y-6 overflow-y-auto pr-1" aria-label="Main navigation">
        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/35">
            Roz ka kaam
          </p>
          <div className="space-y-1">{MAIN_NAV.map(renderLink)}</div>
        </div>
        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/35">
            Admin
          </p>
          <div className="space-y-1">{adminNav.map(renderLink)}</div>
        </div>
      </nav>

      <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-3">
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-saffron-400 text-sm font-bold text-brand-950">
            {initialsOf(user.name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">{user.name}</p>
            <p className="truncate text-xs text-white/50">{user.email}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
              user.role === "owner"
                ? "bg-saffron-400/15 text-saffron-200 ring-saffron-300/30"
                : "bg-brand-400/15 text-brand-200 ring-brand-300/30",
            )}
          >
            {ROLE_LABELS[user.role]}
          </span>
          <form action={logoutAction}>
            <SubmitButton
              pendingLabel="Logout…"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white/70 transition hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-white/20"
            >
              Logout
              <LogOut className="size-3.5" aria-hidden="true" />
            </SubmitButton>
          </form>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ user, children }: { user: AuthUser; children: ReactNode }) {
  const pathname = usePathname() ?? "";
  // Tie the drawer to the route it was opened on, so navigating closes it
  // without a state-syncing effect.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;
  const setOpen = (next: boolean) => setOpenPath(next ? pathname : null);

  // Lock background scroll and close on Escape while the drawer is open.
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenPath(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="min-h-dvh bg-[#f5f4ef]">
      {/* Desktop sidebar */}
      <aside className="sidebar-surface fixed inset-y-0 left-0 z-40 hidden w-72 flex-col p-5 lg:flex">
        <SidebarContent user={user} pathname={pathname} />
      </aside>

      {/* Mobile drawer */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button
            type="button"
            aria-label="Menu band karein"
            className="absolute inset-0 size-full cursor-default bg-slate-950/50 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <div className="sidebar-surface absolute inset-y-0 left-0 flex w-72 max-w-[86vw] flex-col p-5 shadow-2xl">
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Menu band karein"
              className="absolute right-3 top-4 inline-flex size-9 items-center justify-center rounded-xl text-white/70 transition hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-white/20"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
            <SidebarContent user={user} pathname={pathname} />
          </div>
        </div>
      ) : null}

      <div className="lg:pl-72">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-stone-200/80 bg-[#f5f4ef]/85 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Menu kholo"
              className="inline-flex size-10 items-center justify-center rounded-xl border border-stone-300 bg-white text-slate-700 shadow-sm transition hover:bg-stone-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-600/15"
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>
            <Link href="/dashboard" className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-saffron-300 to-saffron-500 text-brand-950">
                <Store className="size-[18px]" aria-hidden="true" />
              </span>
              <span className="text-sm font-bold leading-tight text-slate-900">
                Sunil Store Manager
              </span>
            </Link>
          </div>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-800 text-xs font-bold text-white">
            {initialsOf(user.name)}
          </span>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
