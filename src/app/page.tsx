import Link from "next/link";
import { ArrowRight, Check, Clapperboard, Clock3, Film, Layers, Music4, Radio, Scissors, Sparkles, Wand2, Zap } from "lucide-react";
import { NICHES, PLANS, VOICES } from "@/lib/presets";
import { providerStatus } from "@/lib/config";

const steps = [
  { icon: Sparkles, title: "Pick a niche", body: "29 researched presets or your own prompt — including animated maps. Style, voice and caption look are set once per channel." },
  { icon: Wand2, title: "It researches + writes", body: "Live Wikipedia, Google Trends and Reddit signals feed a hook / body / payoff script in about 40 seconds." },
  { icon: Film, title: "It renders a real MP4", body: "Neural voiceover, word-timed captions, Ken-Burns B-roll, ducked music, 1080×1920, H.264." },
  { icon: Radio, title: "It posts on schedule", body: "Approve or edit in the queue, then publish to Shorts, Reels, TikTok, Threads, LinkedIn, Facebook and X." },
];

export default function LandingPage() {
  const status = providerStatus();
  return (
    <div className="relative overflow-hidden">
      {/* nav */}
      <header className="sticky top-0 z-40 border-b border-white/5 bg-[#07080b]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#c8f751] text-[#07080b]">
              <Clapperboard size={17} strokeWidth={2.4} />
            </span>
            <span className="text-[15px] font-semibold tracking-tight">faceless.studio</span>
          </Link>
          <nav className="hidden items-center gap-7 text-[13.5px] text-white/55 md:flex">
            <a href="#how" className="hover:text-white">How it works</a>
            <a href="#features" className="hover:text-white">Features</a>
            <a href="#stack" className="hover:text-white">Free stack</a>
            <Link href="/pricing" className="hover:text-white">Pricing</Link>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login" className="rounded-lg px-3 py-2 text-[13.5px] text-white/70 hover:text-white">
              Log in
            </Link>
            <Link
              href="/signup"
              className="rounded-xl bg-[#c8f751] px-4 py-2 text-[13.5px] font-medium text-[#07080b] hover:bg-[#d7ff6a]"
            >
              Start free
            </Link>
          </div>
        </div>
      </header>

      {/* hero */}
      <section className="mesh relative">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-24 pt-20 md:grid-cols-[1.05fr_0.95fr] md:pt-28">
          <div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#c8f751]/25 bg-[#c8f751]/8 px-3 py-1.5 text-[12px] text-[#d8ff72]">
              <Zap size={13} /> Zero paid APIs · runs on your own machine
            </div>
            <h1 className="text-[44px] font-semibold leading-[1.02] tracking-[-0.03em] md:text-[62px]">
              Faceless videos,
              <br />
              <span className="bg-gradient-to-r from-[#c8f751] via-[#9ee8a1] to-[#8b7bff] bg-clip-text text-transparent">
                fully automated.
              </span>
            </h1>
            <p className="mt-6 max-w-lg text-[16.5px] leading-relaxed text-white/55">
              Research a niche, write the script, voice it, caption it, cut it and publish it on a schedule.
              A complete AI video SaaS you host yourself — every external service is free, open source or local.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/signup"
                className="inline-flex items-center gap-2 rounded-xl bg-[#c8f751] px-5 py-3 text-[14.5px] font-medium text-[#07080b] transition hover:bg-[#d7ff6a]"
              >
                Create your first channel <ArrowRight size={16} />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-white/12 px-5 py-3 text-[14.5px] text-white/80 hover:border-white/25 hover:bg-white/5"
              >
                View the demo account
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px] text-white/35">
              <span className="flex items-center gap-1.5"><Check size={14} className="text-[#c8f751]" /> 29 niches</span>
              <span className="flex items-center gap-1.5"><Check size={14} className="text-[#c8f751]" /> {VOICES.length} voices · 15 languages</span>
              <span className="flex items-center gap-1.5"><Check size={14} className="text-[#c8f751]" /> 7 publishing adapters</span>
              <span className="flex items-center gap-1.5"><Check size={14} className="text-[#c8f751]" /> REST API + CLI</span>
            </div>
          </div>

          {/* phone preview */}
          <div className="relative mx-auto w-full max-w-[340px]">
            <div className="absolute -inset-10 rounded-full bg-[#8b7bff]/15 blur-3xl" />
            <div className="relative rounded-[38px] border border-white/12 bg-[#0a0c11] p-2.5 shadow-[0_40px_120px_-30px_rgba(0,0,0,0.9)]">
              <div className="relative aspect-[9/19] overflow-hidden rounded-[30px] bg-gradient-to-b from-[#0a3c46] via-[#06202c] to-[#f07832]/40">
                <div className="absolute left-1/2 top-3 h-6 w-24 -translate-x-1/2 rounded-full bg-black/60" />
                <div className="absolute inset-x-0 top-16 flex justify-center">
                  <span className="rounded-full bg-black/40 px-3 py-1 text-[10px] tracking-wide text-white/60">EPISODE 24 · MONEY</span>
                </div>
                <div className="absolute inset-x-0 bottom-32 px-7 text-center">
                  <p className="text-[30px] font-extrabold uppercase leading-[1.05] tracking-tight text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.8)]">
                    COMPOUNDING <span className="text-[#ffd93d]">COMPLETELY</span>
                    <br />
                    CHANGES THE MATH
                  </p>
                </div>
                <div className="absolute inset-x-6 bottom-6 flex items-center justify-between text-[10px] text-white/50">
                  <span className="flex items-center gap-1"><Music4 size={11} /> lofi-drift</span>
                  <span>0:34 / 0:38</span>
                </div>
                <div className="absolute inset-x-6 bottom-12 h-1 overflow-hidden rounded-full bg-white/20">
                  <div className="h-full w-[78%] bg-[#c8f751]" />
                </div>
              </div>
            </div>
            <div className="absolute -left-6 top-16 rounded-xl border border-white/10 bg-[#0f1219]/95 px-3 py-2 shadow-xl backdrop-blur">
              <div className="text-[10px] uppercase tracking-wider text-white/40">Render</div>
              <div className="flex items-center gap-1.5 text-[12px] text-[#c8f751]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#c8f751]" /> 1080×1920 · H.264</div>
            </div>
            <div className="absolute -right-4 bottom-24 rounded-xl border border-white/10 bg-[#0f1219]/95 px-3 py-2 shadow-xl backdrop-blur">
              <div className="text-[10px] uppercase tracking-wider text-white/40">Queued</div>
              <div className="text-[12px] text-white/85">4 posts · auto-approve on</div>
            </div>
          </div>
        </div>
      </section>

      {/* credibility strip */}
      <section className="border-y border-white/5 bg-[#0a0b0f]">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-5 py-8 text-center md:grid-cols-4">
          {[
            ["0", "paid API keys required"],
            ["~50s", "research to finished MP4"],
            ["7", "platforms, one queue"],
            ["100%", "self-hosted, your data"],
          ].map(([big, small]) => (
            <div key={small}>
              <div className="text-[26px] font-semibold tracking-tight">{big}</div>
              <div className="text-[12px] text-white/40">{small}</div>
            </div>
          ))}
        </div>
      </section>

      {/* how */}
      <section id="how" className="mx-auto max-w-6xl px-5 py-24">
        <div className="mb-12 max-w-2xl">
          <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c8f751]">The pipeline</div>
          <h2 className="text-[34px] font-semibold leading-tight tracking-tight md:text-[42px]">
            Four steps between a niche and a published Short.
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-4">
          {steps.map((s, i) => (
            <div key={s.title} className="panel relative p-5">
              <div className="mb-4 flex items-center justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/5 text-[#c8f751]">
                  <s.icon size={17} />
                </span>
                <span className="text-[11px] text-white/25">0{i + 1}</span>
              </div>
              <h3 className="mb-1.5 text-[15px] font-medium">{s.title}</h3>
              <p className="text-[13px] leading-relaxed text-white/45">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* features */}
      <section id="features" className="border-y border-white/5 bg-[#090a0e]">
        <div className="mx-auto  max-w-6xl px-5 py-24">
          <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-xl">
              <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c8f751]">Everything included</div>
              <h2 className="text-[34px] font-semibold leading-tight tracking-tight md:text-[42px]">
                A studio, not a generator.
              </h2>
            </div>
            <p className="max-w-sm text-[14px] leading-relaxed text-white/45">
              Every screen is wired to the same render pipeline. Change a caption style in the Studio and the MP4 is rebuilt for real — not a preview.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              { icon: Layers, t: "28 niche presets", b: "Money, psychology, stoicism, true crime, space… each with its own angle, B-roll vocabulary and hashtags." },
              { icon: Scissors, t: "Faceless Studio", b: "Timeline-accurate caption editing, music bed, effects and B-roll swaps, then a genuine re-render." },
              { icon: Film, t: "Slideshow studio", b: "Turn a set of images and prompts into a narrated carousel with progress bar and per-slide timing." },
              { icon: Clock3, t: "Scheduling + approval", b: "Per-channel posting windows in your timezone. Nothing goes out without your approve." },
              { icon: Radio, t: "7 platform adapters", b: "Real OAuth where the API is free, plus a Demo publisher that records a realistic post with zero setup." },
              { icon: Zap, t: "REST API + CLI", b: "Create channels, generate videos and read the queue from anywhere with a scoped API key." },
            ].map((f) => (
              <div key={f.t} className="group rounded-2xl border border-[#20242e] bg-gradient-to-b from-[#11141b] to-[#0b0d12] p-6 transition hover:border-[#c8f751]/25">
                <span className="mb-4 grid h-10 w-10 place-items-center rounded-xl bg-[#c8f751]/10 text-[#c8f751]">
                  <f.icon size={18} />
                </span>
                <h3 className="mb-1.5 text-[15.5px] font-medium">{f.t}</h3>
                <p className="text-[13px] leading-relaxed text-white/45">{f.b}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* stack */}
      <section id="stack" className="mx-auto max-w-6xl px-5 py-24">
        <div className="grid gap-12 md:grid-cols-[0.9fr_1.1fr] md:items-center">
          <div>
            <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c8f751]">The free stack</div>
            <h2 className="text-[34px] font-semibold leading-tight tracking-tight md:text-[42px]">Nothing here needs a credit card.</h2>
            <p className="mt-5 text-[14.5px] leading-relaxed text-white/50">
              The renderer is FFmpeg. Voices come from Edge neural TTS. Research comes from Wikipedia, Google Trends and Reddit's public endpoints.
              Scripts use Groq, Gemini or OpenRouter free tiers — and a deterministic local writer when you have no key at all.
            </p>
            <div className="mt-6 space-y-2 text-[13px]">
              {[
                ["Script", status.llm.label],
                ["Voice", "Edge neural TTS (no key) · Piper offline option"],
                ["Footage", status.broll.provider === "bundled" ? "Bundled CC0 plates (procedural)" : status.broll.provider],
                ["Render", "FFmpeg: ASS captions, Ken Burns, crossfade, ducking"],
              ].map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-6 border-b border-white/5 pb-2">
                  <span className="text-white/35">{k}</span>
                  <span className="text-right text-white/70">{v}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {NICHES.slice(0, 12).map((n) => (
              <div key={n.key} className="flex items-center gap-2.5 rounded-xl border border-[#20242e] bg-[#0c0e13] px-3.5 py-2.5 text-[13px] text-white/60">
                <span className="text-[15px]">{n.emoji}</span> {n.name}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* pricing teaser */}
      <section className="border-t border-white/5 bg-[#090a0e]">
        <div className="mx-auto max-w-6xl px-5 py-24">
          <div className="mb-10 text-center">
            <h2 className="text-[32px] font-semibold tracking-tight md:text-[38px]">Priced like software, not like magic.</h2>
            <p className="mt-3 text-[14px] text-white/45">Yearly saves 17%. Billing runs in Stripe test mode or a mock path you can complete offline.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {PLANS.map((p) => (
              <div
                key={p.key}
                className={`panel relative p-6 ${p.key === "creator" ? "border-[#c8f751]/30 shadow-[0_20px_80px_-40px_rgba(200,247,81,0.5)]" : ""}`}
              >
                {p.key === "creator" && (
                  <span className="absolute -top-2.5 left-6 rounded-full bg-[#c8f751] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#07080b]">
                    Most popular
                  </span>
                )}
                <div className="text-[13px] text-white/45">{p.name}</div>
                <div className="mt-1 flex items-end gap-1">
                  <span className="text-[36px] font-semibold tracking-tight">${p.priceMonthly}</span>
                  <span className="mb-2 text-[12px] text-white/35">/mo</span>
                </div>
                <p className="mt-1 text-[12.5px] text-white/40">{p.blurb}</p>
                <div className="my-4 h-px bg-white/6" />
                <ul className="space-y-2 text-[12.5px] text-white/55">
                  {p.features.slice(0, 4).map((f) => (
                    <li key={f} className="flex gap-2">
                      <Check size={14} className="mt-0.5 shrink-0 text-[#c8f751]" /> {f}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/signup"
                  className={`mt-6 flex h-10 items-center justify-center rounded-xl text-[13.5px] font-medium ${
                    p.key === "creator" ? "bg-[#c8f751] text-[#07080b]" : "border border-white/12 text-white/75 hover:bg-white/5"
                  }`}
                >
                  {p.priceMonthly === 0 ? "Start free" : `Choose ${p.name}`}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-white/5">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-10 text-[12px] text-white/30 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2">
            <Clapperboard size={14} /> faceless.studio — self-hosted, MIT-style demo build
          </div>
          <div className="flex gap-5">
            <Link href="/pricing" className="hover:text-white/60">Pricing</Link>
            <Link href="/login" className="hover:text-white/60">Log in</Link>
            <span>FFmpeg · edge-tts · Prisma · Next.js</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
