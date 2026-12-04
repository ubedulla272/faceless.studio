"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";
import {
  BarChart3,
  CalendarDays,
  CheckSquare,
  Clapperboard,
  CreditCard,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Plug,
  Settings,
  Sparkles,
  Video,
  Zap,
} from "lucide-react";
import { api } from "@/components/ui";

const nav = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard },
  { href: "/app/channels", label: "Channels", icon: Layers },
  { href: "/app/videos", label: "Library", icon: Video },
  { href: "/app/slideshows", label: "Slideshows", icon: Clapperboard },
  { href: "/app/queue", label: "Approval queue", icon: CheckSquare },
  { href: "/app/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/app/analytics", label: "Analytics", icon: BarChart3 },
];

const nav2 = [
  { href: "/app/connections", label: "Connections", icon: Plug },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

export function AppShell({
  children,
  user,
  pendingCount,
}: {
  children: React.ReactNode;
  user: { name: string; email: string; plan: string; credits: number };
  pendingCount: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const logout = async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.push("/login");
    router.refresh();
  };

  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const links = (
    <nav className="space-y-0.5">
      {nav.map((n) => {
        const active = pathname === n.href || (n.href !== "/app" && pathname.startsWith(n.href));
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={() => setOpen(false)}
            className={clsx(
              "group flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition",
              active ? "bg-white/[0.07] text-white" : "text-white/45 hover:bg-white/[0.04] hover:text-white/80",
            )}
          >
            <n.icon size={16} className={active ? "text-[#c8f751]" : "text-white/35 group-hover:text-white/60"} />
            {n.label}
            {n.href === "/app/queue" && pendingCount > 0 && (
              <span className="ml-auto rounded-full bg-[#c8f751] px-1.5 py-0.5 text-[10px] font-semibold text-[#07080b]">{pendingCount}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      {/* sidebar */}
      <aside
        className={clsx(
          "fixed inset-y-0 left-0 z-40 flex w-[236px] flex-col border-r border-[#1b1e26] bg-[#08090c] px-3 py-4 transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <Link href="/app" className="mb-6 flex items-center gap-2.5 px-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#c8f751] text-[#07080b]">
            <Clapperboard size={17} strokeWidth={2.4} />
          </span>
          <span className="text-[14px] font-semibold tracking-tight">faceless.studio</span>
        </Link>

        <Link
          href="/app/channels/new"
          className="mb-5 flex items-center justify-center gap-2 rounded-xl bg-[#c8f751] px-3 py-2.5 text-[13px] font-medium text-[#07080b] hover:bg-[#d7ff6a]"
        >
          <Sparkles size={15} /> New channel
        </Link>

        {links}

        <div className="my-4 h-px bg-white/5" />
        <nav className="space-y-0.5">
          {nav2.map((n) => {
            const active = pathname.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                onClick={() => setOpen(false)}
                className={clsx(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition",
                  active ? "bg-white/[0.07] text-white" : "text-white/45 hover:bg-white/[0.04] hover:text-white/80",
                )}
              >
                <n.icon size={16} className={active ? "text-[#c8f751]" : "text-white/35"} />
                {n.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3 pt-4">
          <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
            <div className="flex items-center justify-between text-[11px] text-white/40">
              <span className="flex items-center gap-1.5"><Zap size={12} className="text-[#c8f751]" /> Credits</span>
              <span className="uppercase tracking-wider">{user.plan}</span>
            </div>
            <div className="mt-1 flex items-end justify-between">
              <span className="text-[19px] font-semibold">{user.credits}</span>
              <Link href="/pricing" className="text-[11px] text-[#c8f751] hover:underline">Top up</Link>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-[#c8f751]" style={{ width: `${Math.min(100, (user.credits / 600) * 100)}%` }} />
            </div>
          </div>
          <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
            <div className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#c8f751] to-[#8b7bff] text-[11px] font-semibold text-[#07080b]">
              {initials || "S"}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12px] text-white/80">{user.name}</div>
              <div className="truncate text-[10.5px] text-white/30">{user.email}</div>
            </div>
            <button onClick={logout} title="Log out" className="rounded-lg p-1.5 text-white/30 hover:bg-white/5 hover:text-white">
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      {open && <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setOpen(false)} />}

      <div className="flex min-w-0 flex-1 flex-col lg:ml-[236px]">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-[#1b1e26] bg-[#07080b]/85 px-4 backdrop-blur-lg lg:hidden">
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 text-white/60 hover:bg-white/5">
            <Menu size={18} />
          </button>
          <span className="text-[13px] font-medium">faceless.studio</span>
          <span className="ml-auto flex items-center gap-1 rounded-full border border-white/10 px-2 py-1 text-[11px] text-white/50">
            <CreditCard size={11} /> {user.credits}
          </span>
        </header>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
