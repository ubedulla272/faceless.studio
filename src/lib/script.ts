import { NICHE_MAP, type Niche } from "./presets";
import type { Research } from "./research";
import { llmJSON } from "./llm";

export type Script = {
  title: string;
  hook: string;
  beats: string[];
  payoff: string;
  cta: string;
  fullText: string;
  hashtags: string[];
  brollQueries: string[];
  provider: string;
  wordCount: number;
};

const WORDS_PER_SECOND = 2.55;

const SYSTEM = `You write faceless short-form video scripts that people actually finish watching.
Rules:
- First line is a hook under 12 words that creates a curiosity gap. No greetings, no "in this video".
- 4 to 6 body beats. Each beat is ONE idea, 10-22 words, plain spoken English a narrator can read aloud.
- Beats must carry concrete facts from the research block, not generic advice.
- Then a payoff line that resolves the hook, and a CTA under 10 words.
- No emojis, no stage directions, no hashtags inside the spoken text.
- Return JSON only.`;

export function buildLocalScript(niche: Niche | undefined, topic: string, r: Research, targetSeconds: number): Script {
  const budget = Math.round(targetSeconds * WORDS_PER_SECOND);
  const angle = niche?.angle || "Explain the idea clearly and give one thing to do about it.";
  const t = topic.replace(/\.$/, "");
  const tl = t.toLowerCase();

  const hookTemplates = [
    `Most people get ${tl} completely backwards.`,
    `Nobody explains ${tl} like this.`,
    `Here's what nobody tells you about ${tl}.`,
    `${t} is not what you think.`,
    `You've been taught ${tl} wrong, and it's costing you.`,
  ];
  const seed = t.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
  const hook = hookTemplates[seed % hookTemplates.length];

  const clean = (s: string) =>
    s
      .replace(/\([^)]*\)/g, "")
      .replace(/\s+/g, " ")
      .replace(/^(The|A|An)\s+/, (m) => m)
      .trim();

  const facts = r.facts.map(clean).filter((f) => f.length > 24);
  const shuffled = facts.slice(0, 3).concat(facts.slice(3, 6).reverse());
  const connectors = ["Here's the part that matters.", "And it compounds.", "That's the whole mechanism.", "Which changes the decision."];

  const beats: string[] = [];
  let used = hook.split(" ").length;
  for (let i = 0; i < shuffled.length && beats.length < 6; i++) {
    const fact = shuffled[i];
    // keep facts conversational: cap at 26 words, keep the strongest clause
    let line = fact.replace(/\s*\([^)]*\)/g, "");
    if (line.split(" ").length > 26) {
      const cut = line.slice(0, 150);
      line = cut.slice(0, Math.max(cut.lastIndexOf("."), cut.lastIndexOf(","), 100)).trim();
      if (!/[.!?]$/.test(line)) line += ".";
    }
    const words = line.split(" ").length;
    if (used + words > budget - 22) break;
    beatPush(line);
    used += words;
    if (beats.length === 2 && connectors[1]) beatPush(connectors[1]), (used += 4);
  }

  function beatPush(s: string) {
    if (s && !beats.includes(s)) beats.push(s);
  }

  const payoffs = [
    `So the move isn't more effort. It's ${angle.toLowerCase().replace(/\.$/, "")}.`,
    `Once you see the mechanism, the next step stops being obvious — and starts being doable.`,
    `That's the shift: stop optimising the thing, start changing the input.`,
  ];
  const payoff = payoffs[seed % payoffs.length];
  const ctas = ["Follow for one of these a day.", "Save this before you forget it.", "Follow — tomorrow's is sharper."];
  const cta = ctas[seed % ctas.length];

  const fullText = [hook, ...beats, payoff, cta].join(" ");
  return {
    title: t.length > 60 ? t.slice(0, 57) + "…" : t,
    hook,
    beats,
    payoff,
    cta,
    fullText,
    hashtags: (niche?.hashtags || ["#shorts", "#learn", "#facts"]).slice(0, 4),
    brollQueries: niche?.broll || ["abstract background", "city", "texture"],
    provider: "local",
    wordCount: fullText.split(/\s+/).length,
  };
}

export async function writeScript(opts: {
  topic: string;
  nicheKey: string;
  research: Research;
  targetSeconds: number;
  language: string;
}): Promise<Script> {
  const niche = NICHE_MAP[opts.nicheKey] as Niche | undefined;
  const fallback = buildLocalScript(niche, opts.topic, opts.research, opts.targetSeconds);
  const targetWords = Math.round(opts.targetSeconds * WORDS_PER_SECOND);

  const user = `Topic: ${opts.topic}
Niche: ${niche?.name || "Custom"} — ${niche?.angle || ""}
Target length: about ${targetWords} spoken words (${opts.targetSeconds}s at a natural pace).
Language for the narration: ${opts.language}

Research (live sources):
SUMMARY: ${opts.research.summary.slice(0, 900)}
FACTS:
${opts.research.facts.map((f, i) => `${i + 1}. ${f}`).join("\n")}
PEOPLE ALSO ASK:
${opts.research.questions.slice(0, 6).join("\n")}

Return JSON:
{"title":"<=60 char video title","hook":"...","beats":["...", "..."],"payoff":"...","cta":"...","hashtags":["#a","#b"],"brollQueries":["3-6 short stock-footage search phrases, visually concrete, no people's names"]}`;

  const res = await llmJSON<Partial<Script>>(SYSTEM, user);
  if (!res) return fallback;

  const d = res.data;
  const beats = (Array.isArray(d.beats) ? d.beats : []).map((b) => String(b).trim()).filter(Boolean).slice(0, 7);
  if (!d.hook || beats.length < 2) return fallback;
  const hook = String(d.hook).trim();
  const payoff = String(d.payoff || fallback.payoff).trim();
  const cta = String(d.cta || fallback.cta).trim();
  const fullText = [hook, ...beats, payoff, cta].join(" ");

  return {
    title: String(d.title || fallback.title).slice(0, 70),
    hook,
    beats,
    payoff,
    cta,
    fullText,
    hashtags: (Array.isArray(d.hashtags) ? d.hashtags : fallback.hashtags).map(String).slice(0, 5),
    brollQueries: (Array.isArray(d.brollQueries) ? d.brollQueries : fallback.brollQueries).map(String).slice(0, 8),
    provider: `${res.provider}:${res.model}`,
    wordCount: fullText.split(/\s+/).length,
  };
}

/** Splits spoken text into sentences and maps them onto the B-roll queries. */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
