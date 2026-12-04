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

export function buildLocalScript(
  niche: Niche | undefined,
  topic: string,
  r: Research,
  targetSeconds: number,
  language = "en-US",
): Script {
  if (language.toLowerCase().startsWith("hi")) return buildHindiScript(niche, topic, r, targetSeconds);
  const budget = Math.round(targetSeconds * WORDS_PER_SECOND);
  const t = topic.replace(/\.$/, "");
  // mid-sentence form: "Most people get the Darién Gap..." reads better than "The ..."
  const tMid = /^The\s/.test(t) ? "the " + t.slice(4) : t;
  const angle = niche?.angle || "Explain the idea clearly and give one thing to do about it.";

  const seed = t.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
  const hooks = [
    `Most people get ${tMid} completely backwards.`,
    `Nobody explains ${tMid} like this.`,
    `Here's what nobody tells you about ${tMid}.`,
    `${t} is not what you think.`,
    `You've probably misunderstood ${tMid}.`,
  ];
  const hook = hooks[seed % hooks.length];

  // Facts arrive relevance-ranked. Trim each to one spoken sentence, then keep
  // only as many as the word budget allows without dropping the payoff.
  const clean = (raw: string) => {
    let line = raw.replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
    if (line.length > 150) line = line.slice(0, 150);
    line = line.replace(/[,;:]\s*\w*$/, "");
    if (!/[.!?]$/.test(line)) line += ".";
    if (line.split(" ").length > 24) {
      const cut = line.split(" ").slice(0, 23).join(" ");
      line = cut.replace(/[,;:]?\s*\w*$/, "") + ".";
    }
    return line.charAt(0).toUpperCase() + line.slice(1);
  };

  const FRAMING: Record<string, string[]> = {
    maps: ["Here's what the map hides.", "This is where the map stops making sense.", "Look at the shape of it."],
    marketing: ["Here's what actually drives it.", "The mechanic is simpler than it looks."],
    finance: ["Here's the part that moves the number.", "The mechanism is simpler than it sounds."],
    stoicism: ["Here's the practice underneath it.", "The idea is older than the problem."],
  };
  const framings = FRAMING[niche?.key || ""] || ["Here's what actually drives it.", "The part that matters is this."];
  const beats: string[] = [];
  let used = hook.split(" ").length;
  const framed = framings[seed % framings.length];
  beats.push(framed);
  used += framed.split(" ").length;

  const facts = r.facts.map(clean).filter((f) => f.split(" ").length > 3);
  for (const fact of facts) {
    const words = fact.split(" ").length;
    if (beats.length >= 6 || used + words > budget - 20) break;
    if (beats.includes(fact)) continue;
    beats.push(fact);
    used += words;
  }

  // If research was thin, add one niche-level line — never generic filler.
  if (beats.length < 3) {
    const PAD: Record<string, string> = {
      maps: "Nothing about this shape is accidental.",
      finance: "The number that matters is rarely the one on the poster.",
      stoicism: "The practice is older than the problem you are solving.",
    };
    const pad = PAD[niche?.key || ""] || "";
    if (pad) beats.push(pad);
  }

  const PAYOFFS: Record<string, string[]> = {
    maps: [
      `That's why the detour exists — the map was never the whole story.`,
      `Look again and it stops being a gap: it's a decision somebody made.`,
      `That's the part of ${t} the lines don't show.`,
    ],
    marketing: [
      `That's the whole rule — and once you see it in one video, you'll see it in every video.`,
      `So the fix is not more editing. It's deciding the promise before the footage.`,
    ],
  };
  const payoffs = PAYOFFS[niche?.key || ""] || [
    `That's the mechanism behind ${t} — and once you see it, you can't unsee it.`,
    `Which is why ${t} keeps surprising people who only know the headline.`,
    `That's the part worth remembering.`,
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
  const fallback = buildLocalScript(niche, opts.topic, opts.research, opts.targetSeconds, opts.language);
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

/* --------------------------------------------------------------- हिन्दी */

/**
 * Hindi writer. Used whenever the channel language is hi-*. It composes from
 * Hindi research (hi.wikipedia) so the narration, not just the voice, is Hindi.
 */
export function buildHindiScript(niche: Niche | undefined, topic: string, r: Research, targetSeconds: number): Script {
  const budget = Math.round(targetSeconds * WORDS_PER_SECOND * 0.85); // Hindi speaks slower
  const t = topic.replace(/[।.]$/, "").trim();
  const seed = t.split("").reduce((a, c) => a + c.charCodeAt(0), 0);

  const hooks = [
    `${t} के बारे में ज़्यादातर लोग गलत सोचते हैं।`,
    `नक्शे पर ${t} देखिए — पूरी कहानी वहीं छिपी है।`,
    `${t} को लेकर एक बड़ी ग़लतफ़हमी है।`,
  ];
  const hook = hooks[seed % hooks.length];

  let framings = ["असली बात यह है।", "नक्शे पर ध्यान दीजिए।", "यह वाला हिस्सा सबसे ज़रूरी है।"];
  if (hook.includes("नक्शे")) framings = framings.filter((f) => !f.includes("नक्शे"));
  const framing = framings[seed % framings.length];

  const trim = (raw: string) => {
    let line = raw.replace(/\s+/g, " ").trim();
    // Hindi sentences from Wikipedia are long; keep the first clause that fits.
    if (line.split(" ").length > 26) {
      const cut = line.slice(0, 170);
      const at = Math.max(cut.lastIndexOf("।"), cut.lastIndexOf(","), 110);
      line = cut.slice(0, at).trim();
      if (!/[।!?]$/.test(line)) line += "।";
    }
    return line;
  };

  const beats: string[] = [framing];
  let used = (hook + " " + framing).split(" ").length;
  for (const raw of r.facts) {
    const line = trim(raw);
    const words = line.split(" ").length;
    if (beats.length >= 5 || used + words > budget - 14) continue;
    if (beats.includes(line)) continue;
    beats.push(line);
    used += words;
  }
  if (beats.length < 3) beats.push("यह जानकारी नक्शे पर हर दिन दिखती है, पर समझ कम लोगों को है।");

  const maps = niche?.key === "maps";
  const payoffs = maps
    ? [
        "यही वजह है कि यह पतली सी ज़मीन इतनी मायने रखती है।",
        "नक्शा बदल जाता है, जब आप वजह जान लेते हैं।",
      ]
    : [`${t} की असली वजह आसान है — और एक बार दिख जाए तो छूटती नहीं।`];
  const payoff = payoffs[seed % payoffs.length];
  const ctas = ["ऐसे ही एक वीडियो रोज़ — फॉलो कीजिए।", "अगली बार नक्शा देखेंगे तो याद आएगा।", "सेव कर लीजिए, काम आएगा।"];
  const cta = ctas[seed % ctas.length];

  const fullText = [hook, ...beats, payoff, cta].join(" ");
  return {
    title: t.length > 60 ? t.slice(0, 57) + "…" : t,
    hook,
    beats,
    payoff,
    cta,
    fullText,
    hashtags: (niche?.hashtags || ["#shorts", "#india", "#facts"]).slice(0, 4),
    brollQueries: niche?.broll || ["world map", "india"],
    provider: `local-hi`,
    wordCount: fullText.split(/\s+/).length,
  };
}

export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
