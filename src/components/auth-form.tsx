"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Clapperboard, Loader2 } from "lucide-react";
import { api, Button, Input, Label } from "@/components/ui";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState(mode === "login" ? "demo@faceless.studio" : "");
  const [password, setPassword] = useState(mode === "login" ? "demo12345" : "");
  const [name, setName] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify(mode === "signup" ? { email, password, name } : { email, password }),
      });
      router.push("/app");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen">
      <div className="relative hidden flex-1 overflow-hidden border-r border-white/5 bg-[#0a0b0f] md:block">
        <div className="mesh absolute inset-0 opacity-70" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <Link href="/" className="flex items-center gap-2.5 text-[15px] font-semibold">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#c8f751] text-[#07080b]">
              <Clapperboard size={17} strokeWidth={2.4} />
            </span>
            faceless.studio
          </Link>
          <div className="max-w-md">
            <p className="text-[26px] font-medium leading-snug tracking-tight">
              &ldquo;I set up four channels in an afternoon. The queue now fills itself and I only open the approval tab.&rdquo;
            </p>
            <div className="mt-6 flex items-center gap-3">
              <div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-[#c8f751] to-[#8b7bff] text-[13px] font-semibold text-[#07080b]">
                AO
              </div>
              <div className="text-[12.5px]">
                <div className="text-white/80">Ava Okafor</div>
                <div className="text-white/35">runs 6 faceless channels</div>
              </div>
            </div>
          </div>
          <div className="text-[11.5px] text-white/25">Every render is a real 1080×1920 MP4. No stock footage, no placeholder clips.</div>
        </div>
      </div>

      <div className="flex w-full flex-col justify-center px-6 py-16 md:w-[460px] md:px-10">
        <div className="mx-auto w-full max-w-sm">
          <Link href="/" className="mb-10 flex items-center gap-2 text-[13px] text-white/40 hover:text-white md:hidden">
            ← back
          </Link>
          <h1 className="text-[26px] font-semibold tracking-tight">{mode === "login" ? "Welcome back" : "Create your studio"}</h1>
          <p className="mt-1.5 text-[13.5px] text-white/45">
            {mode === "login" ? "Log in to your channels and queue." : "Free plan: 50 render credits, no card."}
          </p>

          <form onSubmit={submit} className="mt-8 space-y-4">
            {mode === "signup" && (
              <div>
                <Label>Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" />
              </div>
            )}
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.com"
                autoComplete="email"
              />
            </div>
            <div>
              <Label hint={mode === "signup" ? "8+ characters" : undefined}>Password</Label>
              <Input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
              />
            </div>
            {error && <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[12.5px] text-red-300">{error}</div>}
            <Button type="submit" className="w-full" size="lg" disabled={busy}>
              {busy && <Loader2 size={15} className="animate-spin" />}
              {mode === "login" ? "Log in" : "Create account"}
            </Button>
          </form>

          {mode === "login" && (
            <div className="mt-5 rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-3 text-[12px] leading-relaxed text-white/45">
              <strong className="font-medium text-white/70">Demo account</strong>
              <br />
              demo@faceless.studio · demo12345 — pre-seeded with channels, videos, a queue and analytics.
            </div>
          )}

          <p className="mt-6 text-center text-[12.5px] text-white/40">
            {mode === "login" ? (
              <>
                No account yet?{" "}
                <Link href="/signup" className="text-[#c8f751] hover:underline">
                  Create one
                </Link>
              </>
            ) : (
              <>
                Already have one?{" "}
                <Link href="/login" className="text-[#c8f751] hover:underline">
                  Log in
                </Link>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
