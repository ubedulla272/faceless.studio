"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, KeyRound, Link2, Loader2, Trash2 } from "lucide-react";
import { Badge, Button, Card, Input, Label, Modal, api } from "@/components/ui";
import { PLATFORMS } from "@/lib/presets";

type Conn = { platform: string; mode: string; status: string; handle: string; lastError: string | null };

const ENV_FOR: Record<string, [string, string]> = {
  youtube: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET"],
  tiktok: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
  instagram: ["META_CLIENT_ID", "META_CLIENT_SECRET"],
  facebook: ["META_CLIENT_ID", "META_CLIENT_SECRET"],
  threads: ["THREADS_CLIENT_ID", "THREADS_CLIENT_SECRET"],
  linkedin: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
  x: ["X_CLIENT_ID", "X_CLIENT_SECRET"],
};

const EXTRA_FIELDS: Record<string, { key: string; label: string }[]> = {
  youtube: [],
  x: [],
  linkedin: [{ key: "author_urn", label: "Author URN (urn:li:person:…)" }],
  facebook: [{ key: "page_id", label: "Facebook Page ID" }],
  instagram: [{ key: "ig_user_id", label: "Instagram Business user id" }, { key: "public_video_url", label: "Public video URL (required)" }],
  threads: [{ key: "threads_user_id", label: "Threads user id" }, { key: "public_video_url", label: "Public video URL (required)" }],
  tiktok: [],
};

export function ConnectionsGrid({ initial }: { initial: Conn[] }) {
  const router = useRouter();
  const [conns, setConns] = useState<Conn[]>(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [handle, setHandle] = useState("");
  const [token, setToken] = useState("");
  const [extra, setExtra] = useState<Record<string, string>>({});

  const map = Object.fromEntries(conns.map((c) => [c.platform, c]));

  const connectDemo = async (platform: string) => {
    setBusy(platform);
    setError(null);
    try {
      const res = await api<{ connection: Conn }>(`/api/connections/${platform}`, {
        method: "POST",
        body: JSON.stringify({ mode: "demo", handle: "@demo" }),
      });
      setConns((c) => [...c.filter((x) => x.platform !== platform), res.connection]);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const saveCreds = async (platform: string) => {
    setBusy(platform);
    setError(null);
    try {
      const res = await api<{ connection: Conn }>(`/api/connections/${platform}`, {
        method: "POST",
        body: JSON.stringify({
          mode: "credentials",
          handle,
          credentials: { access_token: token, ...extra },
        }),
      });
      setConns((c) => [...c.filter((x) => x.platform !== platform), res.connection]);
      setEditing(null);
      setToken("");
      setExtra({});
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async (platform: string) => {
    setBusy(platform);
    try {
      await api(`/api/connections/${platform}`, { method: "DELETE" });
      setConns((c) => c.filter((x) => x.platform !== platform));
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {error && <div className="mb-4 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">{error}</div>}
      <div className="grid gap-3 md:grid-cols-2">
        {PLATFORMS.map((p) => {
          const c = map[p.key];
          const env = ENV_FOR[p.key];
          const connected = c?.status === "connected";
          return (
            <Card key={p.key} className="p-4">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl text-[12px] font-semibold text-white" style={{ background: `${p.color}22`, border: `1px solid ${p.color}44` }}>
                    {p.short}
                  </span>
                  <div>
                    <div className="text-[13.5px] font-medium">{p.name}</div>
                    <div className="text-[11px] text-white/35">{p.needs}</div>
                  </div>
                </div>
                <Badge tone={connected ? "good" : c?.mode === "demo" ? "info" : "neutral"}>
                  {connected ? "live" : c?.mode === "demo" ? "demo" : "not connected"}
                </Badge>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {!c && (
                  <Button size="sm" variant="outline" onClick={() => connectDemo(p.key)} disabled={busy === p.key}>
                    {busy === p.key ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Enable demo
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={c ? "subtle" : "ghost"}
                  onClick={() => {
                    setEditing(p.key);
                    setHandle(c?.handle || "");
                  }}
                >
                  <KeyRound size={12} /> {connected ? "Update token" : "Add credentials"}
                </Button>
                {c && (
                  <button onClick={() => disconnect(p.key)} className="ml-auto text-[11px] text-white/25 hover:text-red-300">
                    <Trash2 size={12} />
                  </button>
                )}
              </div>

              <p className="mt-3 text-[10.5px] leading-relaxed text-white/25">
                App creds: <code className="text-white/45">{env[0]}</code> + <code className="text-white/45">{env[1]}</code> in .env
              </p>
            </Card>
          );
        })}
      </div>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={`Connect ${PLATFORMS.find((p) => p.key === editing)?.name}`} width="max-w-lg">
        <div className="space-y-3">
          <div>
            <Label>Account handle (optional)</Label>
            <Input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@yourchannel" />
          </div>
          <div>
            <Label hint="paste from the OAuth playground">Access token</Label>
            <Input value={token} onChange={(e) => setToken(e.target.value)} placeholder="ya29.… / long-lived token" type="password" />
          </div>
          {(EXTRA_FIELDS[editing || ""] || []).map((f) => (
            <div key={f.key}>
              <Label>{f.label}</Label>
              <Input value={extra[f.key] || ""} onChange={(e) => setExtra({ ...extra, [f.key]: e.target.value })} />
            </div>
          ))}
          <div className="rounded-lg border border-white/8 bg-white/[0.02] p-3 text-[11px] leading-relaxed text-white/40">
            Direct tokens work immediately and are stored per user in the local database. For refreshable OAuth, add your free app&apos;s client
            id and secret to <code className="text-white/60">.env</code> and run the OAuth flow — see the README, section “Publishing”.
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={() => editing && saveCreds(editing)} disabled={busy === editing || !token}>
              {busy === editing && <Loader2 size={14} className="animate-spin" />} Save connection
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
