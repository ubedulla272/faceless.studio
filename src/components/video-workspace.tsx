"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Check,
  ChevronRight,
  Download,
  Film,
  Layers,
  Loader2,
  Music4,
  Play,
  Send,
  Settings2,
  SkipForward,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { Badge, Button, Card, Input, Label, Progress, Select, Tabs, Textarea, Toggle, api } from "@/components/ui";
import { JobWatcher } from "@/components/generate-button";
import { CAPTION_STYLES, MUSIC_TRACKS, PLATFORMS, STYLES, type StyleKey } from "@/lib/presets";

type Options = {
  styleKey: string;
  captionStyle: string;
  captionAccent?: string;
  captionText?: string;
  captionWords?: number;
  fontScale?: number;
  musicTrack: string;
  musicVolume: number;
  effects: string[];
};

type Video = {
  id: string;
  title: string;
  topic: string;
  hook: string;
  status: string;
  durationSec: number;
  mp4Path: string | null;
  thumbPath: string | null;
  views: number;
  likes: number;
  createdAt: string;
  scriptJson: string;
  researchJson: string;
  optionsJson: string;
  versions: { id: string; number: number; mp4Path: string; createdAt: string }[];
  channel: { id: string; name: string; platforms: string; nicheKey: string };
};

type Post = {
  id: string;
  platform: string;
  status: string;
  scheduledAt: string;
  caption: string;
  externalUrl?: string | null;
  error?: string | null;
};

const EFFECTS = [
  { key: "grain", label: "Film grain" },
  { key: "vignette", label: "Vignette" },
  { key: "warm-shift", label: "Warm shift" },
  { key: "punch", label: "Extra punch" },
];

export function VideoWorkspace({ video, posts }: { video: Video; posts: Post[] }) {
  const router = useRouter();
  const initialOptions = useMemo<Options>(() => {
    try {
      const o = JSON.parse(video.optionsJson || "{}");
      return {
        styleKey: o.styleKey || "cinematic",
        captionStyle: o.captionStyle || "bold-yellow",
        captionAccent: o.captionAccent || "",
        captionText: o.captionText || "",
        captionWords: o.captionWords || 3,
        fontScale: o.fontScale || 1,
        musicTrack: o.musicTrack || "ambient-focus",
        musicVolume: o.musicVolume ?? 0.16,
        effects: o.effects || ["grain"],
      };
    } catch {
      return { styleKey: "cinematic", captionStyle: "bold-yellow", captionWords: 3, fontScale: 1, musicTrack: "ambient-focus", musicVolume: 0.16, effects: ["grain"] };
    }
  }, [video.optionsJson]);

  const script = useMemo(() => {
    try {
      return JSON.parse(video.scriptJson || "{}") as { hook?: string; beats?: string[]; payoff?: string; cta?: string; provider?: string; hashtags?: string[] };
    } catch {
      return {};
    }
  }, [video.scriptJson]);

  const research = useMemo(() => {
    try {
      return JSON.parse(video.researchJson || "{}") as { sources?: { title: string; url: string; kind: string }[]; facts?: string[]; providers?: string[] };
    } catch {
      return {};
    }
  }, [video.researchJson]);

  const [tab, setTab] = useState("studio");
  const [opts, setOpts] = useState<Options>(initialOptions);
  const [jobId, setJobId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // publish state
  const channelPlatforms = (video.channel.platforms || "youtube").split(",").filter(Boolean);
  const [platforms, setPlatforms] = useState<string[]>(channelPlatforms);
  const [caption, setCaption] = useState(
    `${video.title}\n\n${(script.hashtags || []).join(" ")}`.trim(),
  );
  const [scheduleMode, setScheduleMode] = useState<"next-slot" | "now" | "manual">("next-slot");
  const [manualAt, setManualAt] = useState(() => {
    const d = new Date(Date.now() + 3600_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [pubBusy, setPubBusy] = useState(false);

  const set = <K extends keyof Options>(k: K, v: Options[K]) => setOpts((p) => ({ ...p, [k]: v }));

  const rerender = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await api<{ jobId: string }>(`/api/videos/${video.id}/rerender`, { method: "POST", body: JSON.stringify(opts) });
      setJobId(res.jobId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const queue = async () => {
    setPubBusy(true);
    setError(null);
    try {
      await api("/api/posts", {
        method: "POST",
        body: JSON.stringify({
          videoId: video.id,
          platforms,
          scheduleMode,
          scheduledAt: scheduleMode === "manual" ? new Date(manualAt).toISOString() : undefined,
          caption,
        }),
      });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPubBusy(false);
    }
  };

  const act = async (postId: string, action: string) => {
    setPubBusy(true);
    try {
      await api(`/api/posts/${postId}`, { method: "PATCH", body: JSON.stringify({ action }) });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPubBusy(false);
    }
  };

  const remove = async () => {
    if (!confirm("Delete this video and its render files?")) return;
    await api(`/api/videos/${video.id}`, { method: "DELETE" });
    router.push("/app/videos");
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <div className="mb-5 flex items-center gap-1.5 text-[12px] text-white/35">
        <Link href="/app/videos" className="hover:text-white">Library</Link>
        <ChevronRight size={12} />
        <Link href={`/app/channels/${video.channel.id}`} className="hover:text-white">{video.channel.name}</Link>
        <ChevronRight size={12} />
        <span className="truncate text-white/60">{video.title}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        {/* player column */}
        <div>
          <div className="relative overflow-hidden rounded-2xl border border-[#20242e] bg-black">
            <div className="relative aspect-[9/16]">
              {video.mp4Path ? (
                <video
                  key={video.mp4Path}
                  src={video.mp4Path}
                  poster={video.thumbPath || undefined}
                  controls
                  playsInline
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-white/25">
                  {video.status === "rendering" ? <Loader2 className="animate-spin" /> : <Film size={26} />}
                  <span className="text-[11.5px]">{video.status}</span>
                </div>
              )}
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            {video.mp4Path && (
              <a
                href={video.mp4Path}
                download
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/10 text-[12px] text-white/70 hover:bg-white/5"
              >
                <Download size={13} /> MP4
              </a>
            )}
            <button
              onClick={remove}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/10 px-3 text-[12px] text-white/40 hover:border-red-500/30 hover:text-red-300"
            >
              <Trash2 size={13} />
            </button>
          </div>

          <div className="mt-5 space-y-2">
            <h1 className="text-[17px] font-medium leading-snug">{video.title}</h1>
            <div className="flex flex-wrap gap-1.5">
              <Badge tone={video.status === "ready" ? "good" : video.status === "failed" ? "bad" : "info"}>{video.status}</Badge>
              <Badge>{Math.round(video.durationSec)}s</Badge>
              <Badge>{video.versions.length} version{video.versions.length > 1 ? "s" : ""}</Badge>
              <Badge tone="neutral">{video.views.toLocaleString()} views</Badge>
            </div>
            <p className="text-[11.5px] leading-relaxed text-white/35">
              {new Date(video.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
              {script.provider && <> · written by {script.provider}</>}
            </p>
          </div>
        </div>

        {/* tabs column */}
        <div>
          <Tabs
            tabs={[
              { key: "studio", label: "Studio" },
              { key: "publish", label: "Publish", badge: posts.length ? String(posts.length) : undefined },
              { key: "script", label: "Script" },
            ]}
            active={tab}
            onChange={setTab}
          />

          {error && <div className="mt-3 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">{error}</div>}

          {tab === "studio" && (
            <div className="mt-4 space-y-5">
              <Card className="p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-[14px] font-medium">Captions</h2>
                    <p className="text-[11.5px] text-white/35">Word-timed from the voiceover. Changes re-render the MP4.</p>
                  </div>
                  <Badge tone="lime">{CAPTION_STYLES.find((c) => c.key === opts.captionStyle)?.name}</Badge>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {CAPTION_STYLES.map((c) => (
                    <button
                      key={c.key}
                      onClick={() => set("captionStyle", c.key)}
                      className={`rounded-lg border p-2 text-left transition ${
                        opts.captionStyle === c.key ? "border-[#c8f751]/60 bg-[#c8f751]/[0.06]" : "border-[#20242e] hover:border-white/20"
                      }`}
                    >
                      <div className="mb-1.5 rounded bg-[#07080b] px-1.5 py-1">
                        <span
                          className="text-[11px] font-extrabold uppercase"
                          style={{ color: "#fff", textShadow: "0 1px 2px #000", fontFamily: c.font.includes("Mono") ? "monospace" : "sans-serif" }}
                        >
                          THE <span style={{ color: opts.captionAccent || c.accent }}>HOOK</span>
                        </span>
                      </div>
                      <div className="text-[11px]">{c.name}</div>
                    </button>
                  ))}
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <div>
                    <Label>Accent</Label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={opts.captionAccent || "#ffdd33"}
                        onChange={(e) => set("captionAccent", e.target.value)}
                        className="h-9 w-12 cursor-pointer rounded-lg border border-white/10 bg-transparent"
                      />
                      <button onClick={() => set("captionAccent", "")} className="text-[11px] text-white/35 hover:text-white">
                        reset
                      </button>
                    </div>
                  </div>
                  <div>
                    <Label>Words per line</Label>
                    <Select value={opts.captionWords} onChange={(e) => set("captionWords", Number(e.target.value))}>
                      <option value={2}>2 — karaoke</option>
                      <option value={3}>3 — default</option>
                      <option value={4}>4 — dense</option>
                    </Select>
                  </div>
                  <div>
                    <Label hint={`${Math.round((opts.fontScale ?? 1) * 100)}%`}>Size</Label>
                    <input
                      type="range"
                      min={0.8}
                      max={1.25}
                      step={0.05}
                      value={opts.fontScale}
                      onChange={(e) => set("fontScale", Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                </div>
              </Card>

              <Card className="p-5">
                <h2 className="mb-3 flex items-center gap-1.5 text-[14px] font-medium">
                  <Music4 size={14} className="text-white/40" /> Music & effects
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {MUSIC_TRACKS.map((m) => (
                    <button
                      key={m.key}
                      onClick={() => set("musicTrack", m.key)}
                      className={`rounded-lg border px-3 py-2 text-left transition ${
                        opts.musicTrack === m.key ? "border-[#c8f751]/50 bg-[#c8f751]/[0.06]" : "border-[#20242e] hover:border-white/20"
                      }`}
                    >
                      <div className="text-[11.5px] font-medium">{m.name}</div>
                      <div className="text-[10px] text-white/30">{m.mood} · {m.bpm} BPM</div>
                    </button>
                  ))}
                </div>
                <div className="mt-4">
                  <Label hint={`${Math.round(opts.musicVolume * 100)}%`}>Music level (voice is sidechain-ducked)</Label>
                  <input
                    type="range"
                    min={0.05}
                    max={0.35}
                    step={0.01}
                    value={opts.musicVolume}
                    onChange={(e) => set("musicVolume", Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div className="mt-4 flex flex-wrap gap-3">
                  {EFFECTS.map((e) => (
                    <Toggle
                      key={e.key}
                      label={e.label}
                      checked={opts.effects.includes(e.key)}
                      onChange={(on) => set("effects", on ? [...opts.effects, e.key] : opts.effects.filter((x) => x !== e.key))}
                    />
                  ))}
                </div>
              </Card>

              <Card className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[14px] font-medium">Re-render</h2>
                    <p className="text-[11.5px] text-white/35">3 credits · ~40s · produces version {video.versions.length + 1}</p>
                  </div>
                  <Button onClick={rerender} disabled={saving || Boolean(jobId)}>
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />} Apply & re-render
                  </Button>
                </div>
                {jobId && (
                  <div className="mt-4">
                    <JobWatcher
                      jobId={jobId}
                      onDone={() => {
                        setJobId(null);
                        router.refresh();
                      }}
                      onError={() => setJobId(null)}
                    />
                  </div>
                )}
                {video.versions.length > 1 && (
                  <div className="mt-4 space-y-1.5">
                    <div className="text-[10.5px] uppercase tracking-wider text-white/30">Version history</div>
                    {video.versions.map((v) => (
                      <a
                        key={v.id}
                        href={v.mp4Path}
                        target="_blank"
                        className="flex items-center justify-between rounded-lg border border-white/6 px-2.5 py-1.5 text-[11.5px] text-white/55 hover:border-white/15"
                      >
                        <span>v{v.number}</span>
                        <span className="text-white/30">{new Date(v.createdAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}</span>
                      </a>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {tab === "publish" && (
            <div className="mt-4 space-y-5">
              <Card className="p-5">
                <h2 className="mb-1 text-[14px] font-medium">Send to the queue</h2>
                <p className="mb-4 text-[11.5px] text-white/35">
                  Posts wait for approval before publishing. Unconnected platforms use the Demo publisher, which records the post for real.
                </p>
                <Label>Platforms</Label>
                <div className="mb-4 flex flex-wrap gap-2">
                  {PLATFORMS.map((p) => {
                    const on = platforms.includes(p.key);
                    return (
                      <button
                        key={p.key}
                        onClick={() => setPlatforms(on ? platforms.filter((x) => x !== p.key) : [...platforms, p.key])}
                        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] transition ${
                          on ? "border-[#c8f751]/40 bg-[#c8f751]/10 text-[#d8ff72]" : "border-white/10 text-white/45 hover:border-white/25"
                        }`}
                      >
                        {on && <Check size={11} />}
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: p.color }} />
                        {p.name}
                      </button>
                    );
                  })}
                </div>
                <Label>Caption</Label>
                <Textarea value={caption} onChange={(e) => setCaption(e.target.value)} className="min-h-[90px] text-[12.5px]" />
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label>When</Label>
                    <Select value={scheduleMode} onChange={(e) => setScheduleMode(e.target.value as "next-slot")}>
                      <option value="next-slot">Next scheduled slot</option>
                      <option value="now">Publish immediately</option>
                      <option value="manual">Pick a time</option>
                    </Select>
                  </div>
                  {scheduleMode === "manual" && (
                    <div>
                      <Label>Date & time</Label>
                      <Input type="datetime-local" value={manualAt} onChange={(e) => setManualAt(e.target.value)} />
                    </div>
                  )}
                </div>
                <Button className="mt-4" onClick={queue} disabled={pubBusy || !platforms.length}>
                  {pubBusy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Add {platforms.length} post
                  {platforms.length > 1 ? "s" : ""} to queue
                </Button>
              </Card>

              <Card className="p-5">
                <h2 className="mb-3 text-[14px] font-medium">Posts for this video</h2>
                {posts.length === 0 ? (
                  <p className="py-3 text-center text-[12px] text-white/30">Nothing queued yet.</p>
                ) : (
                  <div className="space-y-2">
                    {posts.map((p) => (
                      <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/6 px-3 py-2">
                        <span className="h-2 w-2 rounded-full" style={{ background: PLATFORMS.find((x) => x.key === p.platform)?.color || "#888" }} />
                        <span className="text-[12px] text-white/75">{PLATFORMS.find((x) => x.key === p.platform)?.name || p.platform}</span>
                        <Badge
                          tone={p.status === "posted" ? "good" : p.status === "failed" ? "bad" : p.status === "needs_approval" ? "warn" : "info"}
                        >
                          {p.status.replace("_", " ")}
                        </Badge>
                        <span className="text-[11px] text-white/35">
                          {new Date(p.scheduledAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                        </span>
                        <div className="ml-auto flex gap-1.5">
                          {p.status === "needs_approval" && (
                            <Button size="sm" variant="subtle" onClick={() => act(p.id, "approve")}>
                              <Check size={12} /> Approve
                            </Button>
                          )}
                          {(p.status === "approved" || p.status === "failed") && (
                            <Button size="sm" variant="subtle" onClick={() => act(p.id, p.status === "failed" ? "retry" : "publish")}>
                              <Play size={11} /> {p.status === "failed" ? "Retry" : "Post now"}
                            </Button>
                          )}
                          {p.status === "needs_approval" && (
                            <Button size="sm" variant="ghost" onClick={() => act(p.id, "skip")}>
                              <SkipForward size={11} />
                            </Button>
                          )}
                          {p.externalUrl && (
                            <a href={p.externalUrl} target="_blank" className="rounded-lg px-2 py-1 text-[11px] text-[#c8f751] hover:underline">
                              open
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {tab === "script" && (
            <div className="mt-4 space-y-4">
              <Card className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-[14px] font-medium">Script</h2>
                  <Badge tone="neutral">{script.provider || "local"}</Badge>
                </div>
                <div className="space-y-3 text-[13px] leading-relaxed">
                  <div className="rounded-lg border-l-2 border-[#c8f751] bg-[#c8f751]/[0.04] px-3 py-2">
                    <div className="mb-0.5 text-[10px] uppercase tracking-wider text-[#c8f751]/70">Hook</div>
                    <p className="text-white/90">{script.hook}</p>
                  </div>
                  {(script.beats || []).map((b, i) => (
                    <p key={i} className="text-white/65">
                      <span className="mr-2 text-[10px] text-white/25">{String(i + 1).padStart(2, "0")}</span>
                      {b}
                    </p>
                  ))}
                  {script.payoff && (
                    <p className="text-white/80">
                      <span className="mr-2 text-[10px] text-white/25">↳</span>
                      {script.payoff}
                    </p>
                  )}
                  {script.cta && <p className="text-[#d8ff72]/80">{script.cta}</p>}
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {(script.hashtags || []).map((h) => (
                    <span key={h} className="rounded-full bg-white/5 px-2 py-0.5 text-[10.5px] text-white/45">{h}</span>
                  ))}
                </div>
              </Card>

              <Card className="p-5">
                <h2 className="mb-1 flex items-center gap-1.5 text-[14px] font-medium">
                  <Sparkles size={13} className="text-[#c8f751]" /> Research used
                </h2>
                <p className="mb-3 text-[11.5px] text-white/35">
                  {(research.providers || []).length ? `Live: ${research.providers?.join(", ")}` : "Local fact pack"}
                </p>
                <div className="space-y-1.5">
                  {(research.sources || []).map((s, i) => (
                    <div key={i} className="flex items-center gap-2 text-[11.5px]">
                      <Badge tone="neutral">{s.kind}</Badge>
                      {s.url ? (
                        <a href={s.url} target="_blank" className="truncate text-white/60 hover:text-white hover:underline">
                          {s.title}
                        </a>
                      ) : (
                        <span className="text-white/40">{s.title}</span>
                      )}
                    </div>
                  ))}
                </div>
                {(research.facts || []).length > 0 && (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-[11.5px] text-white/40 hover:text-white/70">Facts extracted</summary>
                    <ul className="mt-2 space-y-1.5 text-[11.5px] leading-relaxed text-white/50">
                      {(research.facts || []).map((f, i) => (
                        <li key={i} className="flex gap-2"><span className="text-white/20">{i + 1}.</span>{f}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
