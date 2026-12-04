"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, KeyRound, Loader2, RefreshCw, Sparkles, Trash2, Zap } from "lucide-react";
import { Badge, Button, Card, Input, Label, Select, api } from "@/components/ui";

type Key = { id: string; name: string; prefix: string; createdAt: string; lastUsedAt: string | null };
type Invoice = { id: string; plan: string; interval: string; amountCents: number; status: string; provider: string; createdAt: string };

export function SettingsPanels({
  plan,
  credits,
  keys,
  invoices,
  providers,
}: {
  plan: string;
  credits: number;
  keys: Key[];
  invoices: Invoice[];
  providers: { label: string; value: string; live: boolean; env?: string; where?: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [keyName, setKeyName] = useState("CLI key");
  const [copied, setCopied] = useState<string | null>(null);
  const [interval, setInterval] = useState<"monthly" | "yearly">("monthly");

  const upgrade = async (p: string) => {
    setBusy(p);
    setError(null);
    try {
      const res = await api<{ url: string; provider: string; credits?: number }>("/api/billing/checkout", {
        method: "POST",
        body: JSON.stringify({ plan: p, interval }),
      });
      if (res.provider === "stripe" && res.url.startsWith("http")) {
        window.location.href = res.url;
        return;
      }
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const createKey = async () => {
    setBusy("key");
    try {
      const res = await api<{ key: string }>("/api/keys", { method: "POST", body: JSON.stringify({ name: keyName }) });
      setNewKey(res.key);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const revoke = async (id: string) => {
    setBusy(id);
    await api(`/api/keys/${id}`, { method: "DELETE" });
    router.refresh();
    setBusy(null);
  };

  const copy = async (text: string, tag: string) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(tag);
    setTimeout(() => setCopied(null), 1500);
  };

  const CLI = `# install the CLI once
npx tsx cli/faceless.ts login --email you@studio.com

# create a channel and render a video
npx tsx cli/faceless.ts channel:create --name "Money in 45" --niche finance
npx tsx cli/faceless.ts generate --channel <id> --topic "Why index funds win"
npx tsx cli/faceless.ts videos --json`;

  return (
    <div className="space-y-5">
      {error && <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">{error}</div>}

      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-medium">Plan & credits</h2>
            <p className="text-[11.5px] text-white/35">
              You are on <span className="capitalize text-white/70">{plan}</span> · {credits} credits left
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Select value={interval} onChange={(e) => setInterval(e.target.value as "monthly")} className="h-9 w-[110px] text-[12px]">
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly −17%</option>
            </Select>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { key: "creator", name: "Creator", price: interval === "yearly" ? 289 : 29, credits: 600 },
            { key: "studio", name: "Studio", price: interval === "yearly" ? 787 : 79, credits: 2000 },
          ].map((p) => (
            <div key={p.key} className="rounded-xl border border-white/8 bg-white/[0.02] p-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[13px] font-medium">{p.name}</div>
                  <div className="text-[11px] text-white/35">
                    ${p.price}/{interval === "yearly" ? "yr" : "mo"} · {p.credits} credits
                  </div>
                </div>
                <Button size="sm" onClick={() => upgrade(p.key)} disabled={busy === p.key || plan === p.key}>
                  {busy === p.key ? <Loader2 size={13} className="animate-spin" /> : <Zap size={13} />}
                  {plan === p.key ? "Current" : "Upgrade"}
                </Button>
              </div>
            </div>
          ))}
        </div>
        {invoices.length > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 text-[10.5px] uppercase tracking-wider text-white/30">Invoices</div>
            {invoices.map((i) => (
              <div key={i.id} className="flex items-center justify-between border-t border-white/5 py-1.5 text-[11.5px]">
                <span className="text-white/60 capitalize">{i.plan} · {i.interval}</span>
                <span className="flex items-center gap-2 text-white/35">
                  ${(i.amountCents / 100).toFixed(2)}
                  <Badge tone={i.provider === "stripe" ? "info" : "neutral"}>{i.provider}</Badge>
                  <span>{new Date(i.createdAt).toLocaleDateString("en-US")}</span>
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-[10.5px] leading-relaxed text-white/25">
          Stripe test mode is used when STRIPE_SECRET_KEY and price ids are set; otherwise the mock path grants credits instantly so the flow is
          testable offline. No real charge is ever made in this build.
        </p>
      </Card>

      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-1.5 text-[14px] font-medium"><KeyRound size={14} className="text-white/40" /> API keys</h2>
            <p className="text-[11.5px] text-white/35">Bearer tokens for the REST API and the CLI. Shown once, stored hashed.</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Input value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="Key name" className="max-w-[220px]" />
          <Button onClick={createKey} disabled={busy === "key"}>
            {busy === "key" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Create key
          </Button>
        </div>
        {newKey && (
          <div className="mt-3 rounded-lg border border-[#c8f751]/30 bg-[#c8f751]/[0.06] p-3">
            <div className="mb-1 text-[11px] text-[#d8ff72]">Copy this now — it is not shown again.</div>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-black/40 px-2 py-1.5 text-[11.5px] text-white/80">{newKey}</code>
              <button onClick={() => copy(newKey, "new")} className="rounded p-1.5 text-white/50 hover:bg-white/10 hover:text-white">
                {copied === "new" ? <Check size={13} /> : <Copy size={13} />}
              </button>
            </div>
          </div>
        )}
        <div className="mt-3 space-y-1.5">
          {keys.map((k) => (
            <div key={k.id} className="flex items-center gap-2 rounded-lg border border-white/6 px-3 py-2 text-[11.5px]">
              <span className="text-white/75">{k.name}</span>
              <code className="text-white/35">{k.prefix}…</code>
              <span className="ml-auto text-white/25">
                {k.lastUsedAt ? `used ${new Date(k.lastUsedAt).toLocaleDateString("en-US")}` : "never used"}
              </span>
              <button onClick={() => revoke(k.id)} className="text-white/25 hover:text-red-300">
                <Trash2 size={12} />
              </button>
            </div>
          ))}
          {!keys.length && <p className="py-2 text-[11.5px] text-white/25">No keys yet.</p>}
        </div>
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10.5px] uppercase tracking-wider text-white/30">CLI</span>
            <button onClick={() => copy(CLI, "cli")} className="flex items-center gap-1 text-[10.5px] text-white/35 hover:text-white">
              {copied === "cli" ? <Check size={11} /> : <Copy size={11} />} copy
            </button>
          </div>
          <pre className="overflow-x-auto rounded-lg bg-black/50 p-3 text-[10.5px] leading-relaxed text-white/55">{CLI}</pre>
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="mb-3 text-[14px] font-medium">Providers</h2>
        <div className="space-y-2">
          {providers.map((p) => (
            <div key={p.label} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-2 text-[11.5px] last:border-0">
              <div>
                <div className="flex items-center gap-1.5 text-white/75">
                  <span className={`h-1.5 w-1.5 rounded-full ${p.live ? "bg-emerald-400" : "bg-amber-400"}`} />
                  {p.label}
                </div>
                {p.env && <div className="mt-0.5 text-[10px] text-white/25">{p.env}</div>}
              </div>
              <div className="text-right">
                <div className="text-white/60">{p.value}</div>
                {p.where && <div className="text-[10px] text-white/25">{p.where}</div>}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2 text-[11px] text-white/30">
          <RefreshCw size={12} /> Change values in <code className="text-white/50">.env</code> and restart the dev server.
        </div>
      </Card>
    </div>
  );
}
