"use client";

import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

/* ------------------------------------------------------------------ basics */

export function Button({
  children,
  variant = "primary",
  size = "md",
  className,
  href,
  ...props
}: {
  children: ReactNode;
  variant?: "primary" | "ghost" | "outline" | "danger" | "subtle";
  size?: "sm" | "md" | "lg";
  href?: string;
  className?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap";
  const sizes = { sm: "h-8 px-3 text-[13px]", md: "h-10 px-4 text-sm", lg: "h-12 px-6 text-[15px]" };
  const variants = {
    primary: "bg-[#c8f751] text-[#07080b] hover:bg-[#d7ff6a] shadow-[0_8px_30px_-12px_rgba(200,247,81,0.6)]",
    ghost: "text-white/70 hover:text-white hover:bg-white/5",
    outline: "border border-[#262b36] text-white/90 hover:border-white/30 hover:bg-white/5",
    subtle: "bg-white/5 text-white/80 hover:bg-white/10",
    danger: "bg-red-500/10 text-red-300 border border-red-500/20 hover:bg-red-500/20",
  };
  const cls = clsx(base, sizes[size], variants[variant], className);
  if (href) return <Link href={href} className={cls}>{children}</Link>;
  return (
    <button className={cls} {...props}>
      {children}
    </button>
  );
}

export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx("panel", className)} {...rest}>
      {children}
    </div>
  );
}

export function Label({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between">
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">{children}</span>
      {hint && <span className="text-[11px] text-white/30">{hint}</span>}
    </div>
  );
}

const fieldCls =
  "w-full rounded-xl border border-[#262b36] bg-[#0a0c11] px-3 py-2.5 text-sm text-white placeholder-white/25 outline-none transition focus:border-[#c8f751]/60 focus:ring-2 focus:ring-[#c8f751]/15";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={clsx(fieldCls, props.className)} />;
}
export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={clsx(fieldCls, "min-h-[90px] resize-y leading-relaxed", props.className)} />;
}
export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={clsx(fieldCls, "appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 12 12%22><path d=%22M2 4l4 4 4-4%22 stroke=%22%236b7280%22 stroke-width=%221.5%22 fill=%22none%22/></svg>')] bg-[right_0.75rem_center] bg-no-repeat pr-8", props.className)} />;
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "warn" | "bad" | "info" | "lime" }) {
  const tones = {
    neutral: "bg-white/5 text-white/60 border-white/10",
    good: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20",
    warn: "bg-amber-500/10 text-amber-300 border-amber-500/20",
    bad: "bg-red-500/10 text-red-300 border-red-500/20",
    info: "bg-sky-500/10 text-sky-300 border-sky-500/20",
    lime: "bg-[#c8f751]/10 text-[#d8ff72] border-[#c8f751]/25",
  };
  return (
    <span className={clsx("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", tones[tone])}>
      {children}
    </span>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={clsx("h-1.5 w-full overflow-hidden rounded-full bg-white/8", className)}>
      <div
        className="h-full rounded-full bg-gradient-to-r from-[#8b7bff] to-[#c8f751] transition-all duration-500"
        style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={clsx("flex items-center gap-2.5 text-sm", label ? "text-white/80" : "")}
    >
      <span
        className={clsx(
          "relative h-6 w-11 rounded-full border transition",
          checked ? "border-[#c8f751]/40 bg-[#c8f751]/25" : "border-white/15 bg-white/5",
        )}
      >
        <span
          className={clsx(
            "absolute top-0.5 h-4.5 w-4.5 rounded-full transition-all",
            checked ? "left-[22px] bg-[#c8f751]" : "left-0.5 bg-white/50",
          )}
          style={{ height: 18, width: 18 }}
        />
      </span>
      {label}
    </button>
  );
}

/* -------------------------------------------------------------------- modal */

export function Modal({
  open,
  onClose,
  title,
  children,
  width = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  width?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className={clsx("panel relative w-full p-6", width)}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-lg px-2 text-white/40 hover:bg-white/5 hover:text-white">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- tabs */

export function Tabs({ tabs, active, onChange }: { tabs: { key: string; label: string; badge?: string }[]; active: string; onChange: (k: string) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl border border-[#20242e] bg-[#0b0d12] p-1">
      {tabs.map((t) => (
        <button
          key={t.key}
          onClick={() => onChange(t.key)}
          className={clsx(
            "flex items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-medium transition",
            active === t.key ? "bg-white/10 text-white" : "text-white/45 hover:text-white/80",
          )}
        >
          {t.label}
          {t.badge && <span className="rounded-full bg-[#c8f751]/15 px-1.5 py-0.5 text-[10px] text-[#d8ff72]">{t.badge}</span>}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------- async forms */

export function useSubmit<T = unknown>() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (fn: () => Promise<T>, opts?: { redirect?: string; refresh?: boolean }) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      if (opts?.refresh !== false) router.refresh();
      if (opts?.redirect) router.push(opts.redirect);
      return res;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, submit, setError };
}

export async function api<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data as T;
}
