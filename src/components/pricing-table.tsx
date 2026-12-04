"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Clapperboard } from "lucide-react";
import { PLANS } from "@/lib/presets";

export function PricingTable({ signedIn }: { signedIn: boolean }) {
  const [yearly, setYearly] = useState(false);

  return (
    <div>
      <div className="mb-10 flex items-center justify-center gap-3">
        <span className={`text-[13px] ${!yearly ? "text-white" : "text-white/40"}`}>Monthly</span>
        <button
          onClick={() => setYearly((v) => !v)}
          className={`relative h-7 w-[52px] rounded-full border transition ${yearly ? "border-[#c8f751]/40 bg-[#c8f751]/25" : "border-white/15 bg-white/5"}`}
        >
          <span
            className={`absolute top-1 h-5 w-5 rounded-full transition-all ${yearly ? "left-[26px] bg-[#c8f751]" : "left-1 bg-white/50"}`}
          />
        </button>
        <span className={`text-[13px] ${yearly ? "text-white" : "text-white/40"}`}>
          Yearly <span className="ml-1 rounded-full bg-[#c8f751]/15 px-2 py-0.5 text-[11px] text-[#d8ff72]">save 17%</span>
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {PLANS.map((p) => {
          const price = yearly ? p.priceYearly : p.priceMonthly;
          return (
            <div
              key={p.key}
              className={`panel relative flex flex-col p-6 ${p.key === "creator" ? "border-[#c8f751]/30" : ""}`}
            >
              {p.key === "creator" && (
                <span className="absolute -top-2.5 left-6 rounded-full bg-[#c8f751] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#07080b]">
                  Most popular
                </span>
              )}
              <div className="text-[13px] text-white/45">{p.name}</div>
              <div className="mt-2 flex items-end gap-1.5">
                <span className="text-[38px] font-semibold leading-none tracking-tight">${price}</span>
                <span className="mb-1 text-[12px] text-white/35">/{yearly ? "yr" : "mo"}</span>
              </div>
              <p className="mt-2 text-[12.5px] text-white/40">{p.blurb}</p>
              <div className="my-5 h-px bg-white/6" />
              <ul className="flex-1 space-y-2.5 text-[12.5px] text-white/60">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check size={14} className="mt-0.5 shrink-0 text-[#c8f751]" /> {f}
                  </li>
                ))}
              </ul>
              <Link
                href={signedIn ? `/app/settings?plan=${p.key}&interval=${yearly ? "yearly" : "monthly"}` : "/signup"}
                className={`mt-6 flex h-11 items-center justify-center rounded-xl text-[13.5px] font-medium ${
                  p.key === "creator" ? "bg-[#c8f751] text-[#07080b] hover:bg-[#d7ff6a]" : "border border-white/12 text-white/80 hover:bg-white/5"
                }`}
              >
                {p.priceMonthly === 0 ? "Start free" : `Choose ${p.name}`}
              </Link>
            </div>
          );
        })}
      </div>

      <div className="mt-6 rounded-xl border border-white/8 bg-white/[0.02] px-4 py-3 text-[12px] leading-relaxed text-white/40">
        Billing is wired to Stripe <span className="text-white/60">test mode</span>; without a key the upgrade completes through the mock payment path.
        Credits are charged per render (10 per video, 3 per Studio re-render, 8 per slideshow) and refunded automatically when a render fails.
      </div>

      <div className="mt-14 grid gap-4 md:grid-cols-3">
        {[
          ["Is this really free to run?", "Yes. Every service has a free path: Edge TTS needs no key, research uses public endpoints, the renderer is FFmpeg, and B-roll falls back to the bundled CC0 pack."],
          ["What needs my own account?", "Publishing. Each platform adapter needs a free developer app (YouTube quota, X free tier, Meta, LinkedIn). Demo mode works without any of it."],
          ["Can I swap in paid providers?", "Every adapter is one env var. Groq → OpenAI, edge-tts → ElevenLabs, Pexels → your own stock library. The README lists each swap."],
        ].map(([q, a]) => (
          <div key={q}>
            <div className="mb-1.5 text-[13.5px] font-medium text-white/80">{q}</div>
            <p className="text-[12.5px] leading-relaxed text-white/40">{a}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
