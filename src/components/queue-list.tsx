"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, CheckCheck, Loader2, Play, SkipForward, X } from "lucide-react";
import { Badge, Button, Card, Input, Textarea, api } from "@/components/ui";
import { PLATFORMS } from "@/lib/presets";
import { LocalTime } from "./local-time";

type Post = {
  id: string;
  platform: string;
  status: string;
  scheduledAt: string;
  caption: string;
  externalUrl: string | null;
  error: string | null;
  video: { id: string; title: string; thumbPath: string | null } | null;
  channel: { name: string };
};

export function QueueList({ initial }: { initial: Post[] }) {
  const router = useRouter();
  const [posts, setPosts] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const act = async (id: string, action: string, extra?: Record<string, unknown>) => {
    setBusy(id);
    setError(null);
    try {
      await api(`/api/posts/${id}`, { method: "PATCH", body: JSON.stringify({ action, ...extra }) });
      setPosts((p) => p.filter((x) => x.id !== id || (action !== "skip" && action !== "publish")));
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const approveAll = async () => {
    setBusy("all");
    try {
      for (const p of posts.filter((x) => x.status === "needs_approval")) {
        await api(`/api/posts/${p.id}`, { method: "PATCH", body: JSON.stringify({ action: "approve" }) });
      }
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  const saveCaption = async (id: string) => {
    await act(id, "caption", { caption: draft });
    setEditing(null);
  };

  if (!posts.length) {
    return (
      <Card className="flex flex-col items-center p-14 text-center">
        <CheckCheck size={24} className="mb-3 text-[#c8f751]" />
        <p className="text-[14px] font-medium">Queue is clear</p>
        <p className="mt-1 max-w-sm text-[12.5px] text-white/40">
          Approved videos will appear here before publishing. Generate one, or add posts from a video&apos;s Publish tab.
        </p>
        <Button href="/app/videos" variant="outline" className="mt-4" size="sm">
          Open library
        </Button>
      </Card>
    );
  }

  const pending = posts.filter((p) => p.status === "needs_approval").length;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 text-[12px] text-white/40">
          <Badge tone="warn">{pending} awaiting approval</Badge>
          <Badge tone="info">{posts.filter((p) => p.status === "approved").length} scheduled</Badge>
          {posts.some((p) => p.status === "failed") && <Badge tone="bad">{posts.filter((p) => p.status === "failed").length} failed</Badge>}
        </div>
        {pending > 0 && (
          <Button size="sm" variant="outline" onClick={approveAll} disabled={busy === "all"}>
            {busy === "all" ? <Loader2 size={13} className="animate-spin" /> : <CheckCheck size={13} />} Approve all
          </Button>
        )}
      </div>

      {error && <div className="mb-3 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">{error}</div>}

      <div className="space-y-2">
        {posts.map((p) => {
          const platform = PLATFORMS.find((x) => x.key === p.platform);
          return (
            <Card key={p.id} className="p-3">
              <div className="flex gap-3">
                <Link href={p.video ? `/app/videos/${p.video.id}` : "#"} className="relative h-[86px] w-[48px] shrink-0 overflow-hidden rounded-lg bg-white/5">
                  {p.video?.thumbPath ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.video.thumbPath} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </Link>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-2 w-2 rounded-full" style={{ background: platform?.color || "#888" }} />
                    <span className="text-[12px] text-white/80">{platform?.name || p.platform}</span>
                    <Badge tone={p.status === "failed" ? "bad" : p.status === "needs_approval" ? "warn" : "info"}>
                      {p.status.replace("_", " ")}
                    </Badge>
                    <span className="text-[11px] text-white/35"><LocalTime iso={p.scheduledAt} /></span>
                    <span className="text-[11px] text-white/25">· {p.channel.name}</span>
                  </div>

                  <div className="mt-1.5">
                    {editing === p.id ? (
                      <div className="space-y-1.5">
                        <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} className="min-h-[64px] text-[12px]" />
                        <div className="flex gap-1.5">
                          <Button size="sm" onClick={() => saveCaption(p.id)}>
                            Save
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p
                        className="line-clamp-2 cursor-text text-[12px] leading-relaxed text-white/50 hover:text-white/70"
                        onClick={() => {
                          setEditing(p.id);
                          setDraft(p.caption);
                        }}
                      >
                        {p.caption || p.video?.title}
                      </p>
                    )}
                  </div>

                  {p.status === "failed" && p.error && <p className="mt-1 text-[11px] text-red-400/80">{p.error}</p>}
                  {p.status === "posted" && p.externalUrl && (
                    <a href={p.externalUrl} target="_blank" className="mt-1 inline-block text-[11px] text-[#c8f751] hover:underline">
                      View post →
                    </a>
                  )}
                </div>

                <div className="flex shrink-0 flex-col items-end justify-center gap-1.5">
                  {p.status === "needs_approval" && (
                    <>
                      <Button size="sm" onClick={() => act(p.id, "approve")} disabled={busy === p.id}>
                        {busy === p.id ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Approve
                      </Button>
                      <button onClick={() => act(p.id, "skip")} className="flex items-center gap-1 text-[11px] text-white/30 hover:text-red-300">
                        <X size={11} /> Skip
                      </button>
                    </>
                  )}
                  {p.status === "approved" && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => act(p.id, "publish")} disabled={busy === p.id}>
                        {busy === p.id ? <Loader2 size={12} className="animate-spin" /> : <Play size={11} />} Post now
                      </Button>
                      <button onClick={() => act(p.id, "skip")} className="text-[11px] text-white/30 hover:text-red-300">
                        <SkipForward size={11} className="inline" /> skip
                      </button>
                    </>
                  )}
                  {p.status === "failed" && (
                    <Button size="sm" variant="outline" onClick={() => act(p.id, "retry")}>
                      Retry
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <p className="mt-4 text-center text-[11px] text-white/25">
        Approving schedules the post for its slot. The worker publishes it, or use “Post now” to publish immediately.
      </p>
    </div>
  );
}
