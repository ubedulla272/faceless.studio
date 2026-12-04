"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { Badge, Button, Card, Input, Label, Select, Textarea, Toggle, api } from "@/components/ui";
import { JobWatcher } from "@/components/generate-button";
import { MUSIC_TRACKS } from "@/lib/presets";

type Slide = { text: string; subtext: string; query: string };

export function SlideshowBuilder({ channels }: { channels: { id: string; name: string }[] }) {
  const router = useRouter();
  const [channelId, setChannelId] = useState(channels[0]?.id || "");
  const [title, setTitle] = useState("");
  const [slides, setSlides] = useState<Slide[]>([
    { text: "5 money rules nobody taught you", subtext: "part 1", query: "money dark cinematic" },
    { text: "Pay yourself first", subtext: "before any bill", query: "notebook pen desk" },
    { text: "Automate the transfer", subtext: "remove the decision", query: "phone banking app" },
    { text: "Follow for rule 3", subtext: "", query: "city night skyline" },
  ]);
  const [narrate, setNarrate] = useState(false);
  const [music, setMusic] = useState("lofi-drift");
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setSlide = (i: number, patch: Partial<Slide>) => setSlides((s) => s.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ jobId: string }>("/api/slideshows", {
        method: "POST",
        body: JSON.stringify({
          channelId,
          title: title.trim() || slides[0].text.slice(0, 60),
          slides: slides.map((s) => ({ text: s.text, subtext: s.subtext || undefined, query: s.query || "abstract background" })),
          narrate,
          musicTrack: music,
        }),
      });
      setJobId(res.jobId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <Card className="p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Channel</Label>
              <Select value={channelId} onChange={(e) => setChannelId(e.target.value)}>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Title</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="5 money rules nobody taught you" />
            </div>
          </div>
        </Card>

        <div className="space-y-2">
          {slides.map((s, i) => (
            <Card key={i} className="p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10.5px] uppercase tracking-wider text-white/30">Slide {i + 1}</span>
                <div className="flex gap-1">
                  <button
                    onClick={() => setSlides((arr) => (i === 0 ? arr : [arr[i], ...arr.filter((_, x) => x !== i)]))}
                    className="rounded p-1 text-white/25 hover:bg-white/5 hover:text-white"
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    onClick={() => setSlides((arr) => (i === arr.length - 1 ? arr : [...arr.filter((_, x) => x !== i), arr[i]]))}
                    className="rounded p-1 text-white/25 hover:bg-white/5 hover:text-white"
                  >
                    <ArrowDown size={12} />
                  </button>
                  <button
                    onClick={() => setSlides((arr) => arr.filter((_, x) => x !== i))}
                    disabled={slides.length <= 2}
                    className="rounded p-1 text-white/25 hover:bg-white/5 hover:text-red-300 disabled:opacity-20"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
              <Textarea
                value={s.text}
                onChange={(e) => setSlide(i, { text: e.target.value.slice(0, 140) })}
                placeholder="Big headline for this slide"
                className="min-h-[56px] text-[14px] font-medium"
              />
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <Input value={s.subtext} onChange={(e) => setSlide(i, { subtext: e.target.value })} placeholder="Subtext (optional)" className="text-[12px]" />
                <Input value={s.query} onChange={(e) => setSlide(i, { query: e.target.value })} placeholder="Image search: e.g. city night" className="text-[12px]" />
              </div>
            </Card>
          ))}
        </div>

        <Button
          variant="outline"
          onClick={() => setSlides((s) => [...s, { text: "", subtext: "", query: "abstract background" }])}
          disabled={slides.length >= 10}
        >
          <Plus size={14} /> Add slide
        </Button>

        {error && <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">{error}</div>}
      </div>

      <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <Card className="p-5">
          <h2 className="mb-3 text-[14px] font-medium">Render settings</h2>
          <Label>Music</Label>
          <Select value={music} onChange={(e) => setMusic(e.target.value)}>
            {MUSIC_TRACKS.map((m) => (
              <option key={m.key} value={m.key}>{m.name}</option>
            ))}
          </Select>
          <div className="mt-3 flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2.5">
            <div>
              <div className="text-[12px] text-white/75">Narrate</div>
              <div className="text-[10px] text-white/35">Voiceover of all slide text</div>
            </div>
            <Toggle checked={narrate} onChange={setNarrate} />
          </div>
          <div className="mt-3 text-[11px] text-white/30">
            {slides.length} slides · ~{Math.round(slides.length * 3.4)}s · 8 credits
          </div>
          <Button className="mt-3 w-full" onClick={create} disabled={busy || !channelId || slides.some((s) => !s.text.trim())}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Render slideshow
          </Button>
        </Card>

        {jobId && (
          <Card className="p-4">
            <JobWatcher
              jobId={jobId}
              onDone={() => {
                setJobId(null);
                router.push("/app/slideshows");
                router.refresh();
              }}
            />
          </Card>
        )}

        <Card className="p-4">
          <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium"><Badge tone="neutral">tip</Badge></div>
          <p className="text-[11px] leading-relaxed text-white/35">
            Image queries resolve against your B-roll provider. With no stock key, the bundled CC0 plates are used, so the slideshow still
            renders a real 1080×1920 MP4.
          </p>
        </Card>
      </div>
    </div>
  );
}
