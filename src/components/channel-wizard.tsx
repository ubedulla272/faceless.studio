"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, Play, Search, Sparkles, Wand2 } from "lucide-react";
import { Badge, Button, Card, Input, Label, Progress, Select, Textarea, api } from "@/components/ui";
import { CAPTION_STYLES, MUSIC_TRACKS, NICHES, PLATFORMS, STYLES, VOICES, type StyleKey } from "@/lib/presets";

type Draft = {
  nicheKey: string;
  nichePrompt: string;
  name: string;
  handle: string;
  stylePreset: StyleKey;
  voiceId: string;
  language: string;
  captionStyle: string;
  musicTrack: string;
  targetSeconds: number;
  platforms: string[];
};

const LANGUAGES = [...new Set(VOICES.map((v) => v.lang))];
const LANG_LABEL: Record<string, string> = {
  "en-US": "English (US)", "en-GB": "English (UK)", "es-ES": "Spanish (ES)", "es-MX": "Spanish (MX)", "fr-FR": "French",
  "de-DE": "German", "pt-BR": "Portuguese (BR)", "it-IT": "Italian", "hi-IN": "Hindi", "ja-JP": "Japanese",
  "ko-KR": "Korean", "ar-SA": "Arabic", "ru-RU": "Russian", "tr-TR": "Turkish", "id-ID": "Indonesian",
  "nl-NL": "Dutch", "pl-PL": "Polish", "zh-CN": "Chinese",
};

export function ChannelWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
  const [d, setD] = useState<Draft>({
    nicheKey: "finance",
    nichePrompt: "",
    name: "",
    handle: "",
    stylePreset: "luxury",
    voiceId: "en-US-AriaNeural",
    language: "en-US",
    captionStyle: "bold-yellow",
    musicTrack: "uplift",
    targetSeconds: 35,
    platforms: ["youtube", "instagram"],
  });

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const niche = NICHES.find((n) => n.key === d.nicheKey);
  const style = STYLES[d.stylePreset];
  const capStyle = CAPTION_STYLES.find((c) => c.key === d.captionStyle)!;
  const filtered = useMemo(
    () => NICHES.filter((n) => (n.name + n.blurb + n.key).toLowerCase().includes(q.toLowerCase())),
    [q],
  );

  const pickNiche = (key: string) => {
    const n = NICHES.find((x) => x.key === key);
    setD((p) => ({
      ...p,
      nicheKey: key,
      stylePreset: n?.style || p.stylePreset,
      voiceId: n?.voice || p.voiceId,
      name: p.name || n?.name || "",
      nichePrompt: key === "custom" ? p.nichePrompt : `${n?.angle || ""} Focus on ${n?.topics[0] || "the essentials"}.`,
    }));
  };

  const previewVoice = async (id: string) => {
    setPreviewing(id);
    try {
      const res = await api<{ url: string }>("/api/voice-preview", { method: "POST", body: JSON.stringify({ voice: id }) });
      audio?.pause();
      const a = new Audio(res.url);
      setAudio(a);
      await a.play();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPreviewing(null);
    }
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ channel: { id: string } }>("/api/channels", {
        method: "POST",
        body: JSON.stringify({
          ...d,
          name: d.name.trim() || niche?.name || "New channel",
          nichePrompt: d.nichePrompt.trim() || niche?.angle || "Explain one useful idea clearly.",
        }),
      });
      router.push(`/app/channels/${res.channel.id}`);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const steps = ["Niche", "Details", "Look", "Voice"];

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
      <div>
        <div className="mb-6 flex items-center gap-2">
          {steps.map((s, i) => (
            <div key={s} className="flex flex-1 items-center gap-2">
              <button
                onClick={() => setStep(i)}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11.5px] font-medium transition ${
                  i === step ? "bg-[#c8f751] text-[#07080b]" : i < step ? "bg-[#c8f751]/20 text-[#d8ff72]" : "bg-white/5 text-white/35"
                }`}
              >
                {i < step ? <Check size={13} /> : i + 1}
              </button>
              <span className={`hidden text-[12px] sm:block ${i === step ? "text-white" : "text-white/35"}`}>{s}</span>
              {i < steps.length - 1 && <div className="h-px flex-1 bg-white/8" />}
            </div>
          ))}
        </div>

        {step === 0 && (
          <div>
            <h2 className="text-[20px] font-semibold tracking-tight">What is this channel about?</h2>
            <p className="mt-1 text-[12.5px] text-white/40">Pick a researched niche — it sets the scripting angle, B-roll vocabulary and hashtags.</p>
            <div className="relative mt-4">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search 28 niches…" className="pl-9" />
            </div>
            <div className="mt-4 grid max-h-[420px] grid-cols-2 gap-2 overflow-y-auto scroll-thin pr-1 sm:grid-cols-3">
              {filtered.map((n) => (
                <button
                  key={n.key}
                  onClick={() => pickNiche(n.key)}
                  className={`rounded-xl border p-3 text-left transition ${
                    d.nicheKey === n.key ? "border-[#c8f751]/50 bg-[#c8f751]/[0.07]" : "border-[#20242e] bg-[#0c0e13] hover:border-white/20"
                  }`}
                >
                  <div className="text-[17px]">{n.emoji}</div>
                  <div className="mt-1 text-[12.5px] font-medium">{n.name}</div>
                  <div className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-white/35">{n.blurb}</div>
                </button>
              ))}
              <button
                onClick={() => pickNiche("custom")}
                className={`rounded-xl border border-dashed p-3 text-left transition ${
                  d.nicheKey === "custom" ? "border-[#c8f751]/50 bg-[#c8f751]/[0.07]" : "border-white/12 hover:border-white/25"
                }`}
              >
                <div className="text-[17px]">✨</div>
                <div className="mt-1 text-[12.5px] font-medium">Custom</div>
                <div className="mt-0.5 text-[10.5px] leading-snug text-white/35">Your own topic and angle</div>
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-[20px] font-semibold tracking-tight">Channel details</h2>
              <p className="mt-1 text-[12.5px] text-white/40">The angle is fed to the writer on every video. Keep it specific.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label>Channel name</Label>
                <Input value={d.name} onChange={(e) => set("name", e.target.value)} placeholder={niche?.name || "My channel"} />
              </div>
              <div>
                <Label hint="optional">Handle</Label>
                <Input value={d.handle} onChange={(e) => set("handle", e.target.value)} placeholder="@moneyin45" />
              </div>
            </div>
            <div>
              <Label hint={`${d.nichePrompt.length}/600`}>Scripting angle</Label>
              <Textarea
                value={d.nichePrompt}
                onChange={(e) => set("nichePrompt", e.target.value.slice(0, 600))}
                placeholder={niche?.angle || "Explain one useful idea in about 35 seconds, with a concrete example."}
                className="min-h-[110px]"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label hint={`${d.targetSeconds}s`}>Target length</Label>
                <input
                  type="range"
                  min={15}
                  max={75}
                  step={5}
                  value={d.targetSeconds}
                  onChange={(e) => set("targetSeconds", Number(e.target.value))}
                  className="w-full"
                />
                <div className="mt-1 flex justify-between text-[10.5px] text-white/30">
                  <span>15s</span>
                  <span>~{Math.round(d.targetSeconds * 2.55)} words</span>
                  <span>75s</span>
                </div>
              </div>
              <div>
                <Label>Language</Label>
                <Select value={d.language} onChange={(e) => set("language", e.target.value)}>
                  {LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {LANG_LABEL[l] || l}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div>
              <Label>Post to</Label>
              <div className="flex flex-wrap gap-2">
                {PLATFORMS.map((p) => {
                  const on = d.platforms.includes(p.key);
                  return (
                    <button
                      key={p.key}
                      onClick={() => set("platforms", on ? d.platforms.filter((x) => x !== p.key) : [...d.platforms, p.key])}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] transition ${
                        on ? "border-[#c8f751]/40 bg-[#c8f751]/10 text-[#d8ff72]" : "border-white/10 text-white/45 hover:border-white/25"
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: p.color }} />
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-[20px] font-semibold tracking-tight">Visual style</h2>
              <p className="mt-1 text-[12.5px] text-white/40">Drives the colour grade applied to every B-roll plate and the fallback palette.</p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {Object.entries(STYLES).map(([key, s]) => (
                <button
                  key={key}
                  onClick={() => set("stylePreset", key as StyleKey)}
                  className={`overflow-hidden rounded-xl border text-left transition ${
                    d.stylePreset === key ? "border-[#c8f751]/60" : "border-[#20242e] hover:border-white/25"
                  }`}
                >
                  <div className="h-16 w-full" style={{ background: s.swatch }} />
                  <div className="bg-[#0c0e13] p-2">
                    <div className="text-[11.5px] font-medium">{s.name}</div>
                    <div className="line-clamp-1 text-[10px] text-white/30">{s.blurb}</div>
                  </div>
                </button>
              ))}
            </div>
            <div>
              <Label>Caption style</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {CAPTION_STYLES.map((c) => (
                  <button
                    key={c.key}
                    onClick={() => set("captionStyle", c.key)}
                    className={`rounded-xl border p-3 text-left transition ${
                      d.captionStyle === c.key ? "border-[#c8f751]/60 bg-[#c8f751]/[0.05]" : "border-[#20242e] hover:border-white/20"
                    }`}
                  >
                    <div className="mb-2 rounded-md bg-[#080a0e] p-2">
                      <span
                        className="text-[13px] font-extrabold uppercase leading-tight"
                        style={{
                          color: c.color === "&H00FFFFFF" ? "#fff" : c.accent,
                          textShadow: "0 1px 2px #000",
                          fontFamily: c.font.includes("Mono") ? "monospace" : "sans-serif",
                        }}
                      >
                        THE <span style={{ color: c.accent }}>HOOK</span> LANDS
                      </span>
                    </div>
                    <div className="text-[11.5px] font-medium">{c.name}</div>
                    <div className="line-clamp-1 text-[10px] text-white/30">{c.blurb}</div>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label>Music bed</Label>
              <div className="grid grid-cols-2 gap-2">
                {MUSIC_TRACKS.map((m) => (
                  <button
                    key={m.key}
                    onClick={() => set("musicTrack", m.key)}
                    className={`rounded-lg border px-3 py-2 text-left transition ${
                      d.musicTrack === m.key ? "border-[#c8f751]/50 bg-[#c8f751]/[0.06]" : "border-[#20242e] hover:border-white/20"
                    }`}
                  >
                    <div className="text-[11.5px] font-medium">{m.name}</div>
                    <div className="text-[10px] text-white/30">{m.mood} · {m.bpm} BPM</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-[20px] font-semibold tracking-tight">Voice</h2>
              <p className="mt-1 text-[12.5px] text-white/40">Edge neural voices, streamed locally. No key, no quota.</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {VOICES.filter((v) => v.lang === d.language || v.lang === "en-US").slice(0, 10).map((v) => (
                <div
                  key={v.id}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 transition ${
                    d.voiceId === v.id ? "border-[#c8f751]/50 bg-[#c8f751]/[0.06]" : "border-[#20242e]"
                  }`}
                >
                  <button onClick={() => set("voiceId", v.id)} className="flex-1 text-left">
                    <div className="text-[12px] font-medium">
                      {v.name} <span className="text-white/30">· {v.gender}</span>
                    </div>
                    <div className="text-[10px] text-white/30">{v.vibe} · {v.lang}</div>
                  </button>
                  <button
                    onClick={() => previewVoice(v.id)}
                    className="grid h-7 w-7 place-items-center rounded-full bg-white/5 text-white/60 hover:bg-white/10 hover:text-white"
                  >
                    {previewing === v.id ? <Loader2 size={12} className="animate-spin" /> : <Play size={11} />}
                  </button>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3 text-[11.5px] leading-relaxed text-white/35">
              Voice cloning is an adapter, not a default: drop a Piper or ElevenLabs key in <code className="text-white/60">.env</code> and swap
              <code className="mx-1 text-white/60">TTS_PROVIDER</code>. Cloning needs consent from the speaker — the app never enables it silently.
            </div>
          </div>
        )}

        {error && <div className="mt-4 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[12.5px] text-red-300">{error}</div>}

        <div className="mt-8 flex items-center justify-between">
          <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
            <ArrowLeft size={15} /> Back
          </Button>
          {step < 3 ? (
            <Button onClick={() => setStep((s) => s + 1)}>
              Continue <ArrowRight size={15} />
            </Button>
          ) : (
            <Button onClick={create} disabled={busy}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Create channel
            </Button>
          )}
        </div>
      </div>

      {/* live preview */}
      <div className="lg:sticky lg:top-6 lg:self-start">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">Preview</span>
          <Badge tone="lime">{niche?.name || "Custom"}</Badge>
        </div>
        <div className="relative overflow-hidden rounded-[28px] border border-white/12 bg-[#07080b] p-2">
          <div
            className="relative aspect-[9/17] overflow-hidden rounded-[22px]"
            style={{ background: style.swatch }}
          >
            <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/70" />
            <div className="absolute inset-x-0 top-4 flex justify-center">
              <span className="rounded-full bg-black/40 px-2.5 py-0.5 text-[9px] tracking-wide text-white/70">
                @{(d.handle || "yourchannel").replace("@", "")}
              </span>
            </div>
            <div className="absolute inset-x-4 bottom-20">
              <p
                className="text-center font-extrabold uppercase leading-[1.08] tracking-tight"
                style={{
                  color: capStyle.color === "&H00FFFFFF" ? "#fff" : capStyle.accent,
                  textShadow: "0 2px 10px rgba(0,0,0,0.85)",
                  fontSize: capStyle.size * 0.28,
                  letterSpacing: capStyle.font.includes("Mono") ? "0.02em" : "-0.01em",
                }}
              >
                {capStyle.uppercase ? "THIS IS " : "This is "}
                <span style={{ color: capStyle.accent }}>{capStyle.uppercase ? "THE HOOK" : "the hook"}</span>
              </p>
            </div>
            <div className="absolute inset-x-4 bottom-12 h-0.5 overflow-hidden rounded-full bg-white/25">
              <div className="h-full w-1/3 bg-[#c8f751]" />
            </div>
            <div className="absolute inset-x-4 bottom-6 flex items-center justify-between text-[8.5px] text-white/60">
              <span>{d.musicTrack}</span>
              <span>0:{String(d.targetSeconds).padStart(2, "0")}</span>
            </div>
          </div>
        </div>
        <div className="mt-3 space-y-1.5 text-[11px] text-white/35">
          <div className="flex justify-between"><span>Voice</span><span className="text-white/60">{VOICES.find((v) => v.id === d.voiceId)?.name}</span></div>
          <div className="flex justify-between"><span>Length</span><span className="text-white/60">{d.targetSeconds}s</span></div>
          <div className="flex justify-between"><span>Platforms</span><span className="text-white/60">{d.platforms.length}</span></div>
        </div>
      </div>
    </div>
  );
}
