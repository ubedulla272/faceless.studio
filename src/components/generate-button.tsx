"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles, Wand2, X } from "lucide-react";
import { Badge, Button, Input, Label, Modal, Progress, Select, Textarea, api } from "@/components/ui";
import { NICHE_MAP } from "@/lib/presets";

type ChannelLite = { id: string; name: string; nicheKey: string; nichePrompt: string; targetSeconds: number };

type Job = { id: string; status: string; stage: string; progress: number; message: string; videoId?: string | null; error?: string };

const STAGE_LABEL: Record<string, string> = {
  queued: "Queued",
  research: "Researching live sources",
  script: "Writing the script",
  voice: "Recording voiceover",
  broll: "Sourcing B-roll",
  captions: "Timing captions",
  render: "Rendering 1080×1920",
  done: "Done",
  failed: "Failed",
};

export function JobWatcher({
  jobId,
  onDone,
  onError,
  compact,
}: {
  jobId: string;
  onDone?: (videoId: string) => void;
  onError?: (message: string) => void;
  compact?: boolean;
}) {
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const { job } = await api<{ job: Job }>(`/api/jobs/${jobId}`);
        if (!alive) return;
        setJob(job);
        if (job.status === "done" && !done.current) {
          done.current = true;
          onDone?.(job.videoId || "");
          return;
        }
        if (job.status === "failed") {
          setError(job.error || "Render failed");
          if (!done.current) {
            done.current = true;
            onError?.(job.error || "Render failed");
          }
          return;
        }
        setTimeout(tick, 1400);
      } catch (e) {
        if (!alive) return;
        setError((e as Error).message);
      }
    };
    tick();
    return () => {
      alive = false;
    };
  }, [jobId, onDone, onError]);

  const stage = job?.stage || "queued";
  const pct = job?.progress ?? 0;

  return (
    <div className={compact ? "" : "rounded-xl border border-[#20242e] bg-[#0b0d12] p-4"}>
      <div className="mb-2 flex items-center justify-between text-[12.5px]">
        <span className="flex items-center gap-2 text-white/75">
          {job?.status !== "done" && job?.status !== "failed" && <Loader2 size={13} className="animate-spin text-[#c8f751]" />}
          {STAGE_LABEL[stage] || stage}
        </span>
        <span className="tabular-nums text-white/40">{job?.status === "failed" ? "—" : `${pct}%`}</span>
      </div>
      <Progress value={job?.status === "failed" ? 100 : pct} />
      <p className="mt-2 truncate text-[11.5px] text-white/40">{error || job?.message || "Starting…"}</p>
      {error && <p className="mt-1 text-[11px] text-red-400">Credits for failed renders are refunded automatically.</p>}
    </div>
  );
}

export function GenerateButton({
  channels,
  defaultChannelId,
  label = "Generate video",
  size = "md",
}: {
  channels: ChannelLite[];
  defaultChannelId?: string;
  label?: string;
  size?: "sm" | "md" | "lg";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [channelId, setChannelId] = useState(defaultChannelId || channels[0]?.id || "");
  const [topic, setTopic] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const channel = channels.find((c) => c.id === channelId);
  const niche = channel ? NICHE_MAP[channel.nicheKey] : undefined;

  const start = async () => {
    if (!channelId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ jobId: string }>("/api/generate", {
        method: "POST",
        body: JSON.stringify({ channelId, topic: topic.trim() || undefined }),
      });
      setJobId(res.jobId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setOpen(false);
    setJobId(null);
    setTopic("");
    setError(null);
    router.refresh();
  };

  if (!channels.length) {
    return (
      <Button href="/app/channels/new" size={size}>
        <Sparkles size={15} /> Create a channel first
      </Button>
    );
  }

  return (
    <>
      <Button size={size} onClick={() => setOpen(true)}>
        <Wand2 size={15} /> {label}
      </Button>
      <Modal open={open} onClose={close} title={jobId ? "Rendering" : "Generate a video"} width="max-w-xl">
        {!jobId ? (
          <div className="space-y-4">
            <div>
              <Label>Channel</Label>
              <Select value={channelId} onChange={(e) => setChannelId(e.target.value)}>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label hint="optional — leave blank to pick a niche topic">Topic</Label>
              <Textarea
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={niche ? `e.g. ${niche.topics[0]}` : "e.g. Why compound interest feels slow at first"}
              />
              {niche && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {niche.topics.slice(0, 4).map((t) => (
                    <button
                      key={t}
                      onClick={() => setTopic(t)}
                      className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11.5px] text-white/55 hover:border-[#c8f751]/30 hover:text-white"
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.02] px-3.5 py-2.5 text-[12px] text-white/45">
              <span>Cost</span>
              <span className="text-white/80">10 credits · {channel?.targetSeconds ?? 35}s video</span>
            </div>
            {error && <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[12.5px] text-red-300">{error}</div>}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button onClick={start} disabled={busy || !channelId}>
                {busy && <Loader2 size={14} className="animate-spin" />} Generate
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <JobWatcher
              jobId={jobId}
              onDone={(videoId) => {
                router.refresh();
                if (videoId) router.push(`/app/videos/${videoId}`);
                setOpen(false);
                setJobId(null);
              }}
            />
            <div className="rounded-xl border border-white/8 bg-white/[0.02] px-3.5 py-3 text-[11.5px] leading-relaxed text-white/40">
              Research → script → voiceover → B-roll → captions → encode. This takes about a minute on a laptop; you can close this
              dialog and the render keeps going.
            </div>
            <div className="flex items-center justify-between">
              <Badge tone="info">Real MP4 · 1080×1920</Badge>
              <Button variant="ghost" size="sm" onClick={close}>
                <X size={13} /> Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
