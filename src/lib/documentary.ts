import type { Research } from "./research";
import type { Script } from "./script";

/**
 * Documentary shorts.
 *
 * A documentary is not a "hook + 5 tips" short: it is a short film about a real
 * subject, narrated calmly, with dates and numbers carrying the story. These are
 * authored mini-docs (the same model as the long-form map chapters), so the copy
 * is reviewable and no LLM key is needed. Anything without an authored piece
 * falls back to a calm research-driven narration.
 */

type DocShort = {
  match: RegExp;
  title: string;
  language: string;
  lines: string[];
  hashtags: string[];
};

export const DOC_SHORTS: DocShort[] = [
  {
    match: /भुवन|bhuvan\s*bam|bb ki vines|बीबी की वाइन्स/i,
    title: "भुवन बाम — कमरे से स्क्रीन तक",
    language: "hi",
    lines: [
      "दिल्ली के एक साधारण घर में 1994 में जन्मा एक लड़का — कैमरा नहीं था, सिर्फ़ एक फ़ोन था।",
      "2015 में उसने यूट्यूब पर वीडियो डालने शुरू किए: एक शरीर, कई किरदार।",
      "बीबी की वाइन्स घर-घर पहुँच गई।",
      "2017 में भुवन बाम पहले भारतीय यूट्यूबर बने जिनके दस मिलियन सब्सक्राइबर हुए।",
      "फिर ढिंडोरा और ताज़ा ख़बर — कमरे का लड़का स्क्रीन का चेहरा बन गया।",
    ],
    hashtags: ["#भुवनबाम", "#bbkivines", "#documentary", "#youtube"],
  },
];

const clean = (raw: string) => {
  let line = raw.replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  if (line.length > 150) line = line.slice(0, 150).replace(/[,;:]\s*\w*$/, "");
  if (!/[।.!?]$/.test(line)) line += "।";
  return line;
};

export function documentaryScript(opts: {
  topic: string;
  research: Research;
  language: string;
  targetSeconds: number;
}): Script {
  const t = opts.topic.trim();
  const authored = /^hi/i.test(opts.language) ? DOC_SHORTS.find((d) => d.match.test(t)) : undefined;

  let lines: string[];
  let title: string;
  let hashtags: string[];

  if (authored) {
    lines = authored.lines;
    title = authored.title;
    hashtags = authored.hashtags;
  } else {
    const facts = opts.research.facts.map(clean).filter((f) => f.split(/\s+/).length > 4).slice(0, 4);
    lines = [
      `${t} — एक ऐसी कहानी जो सुनी जानी चाहिए।`,
      ...facts,
      "और यहीं से असली बात शुरू होती है।",
    ];
    title = t.length > 60 ? `${t.slice(0, 57)}…` : t;
    hashtags = ["#documentary", "#story", "#shorts"];
  }

  const fullText = lines.join(" ");
  return {
    title,
    hook: lines[0],
    beats: lines.slice(1, -1),
    payoff: lines[lines.length - 1],
    cta: "",
    fullText,
    hashtags,
    brollQueries: ["studio", "microphone", "city night"],
    provider: authored ? "local-hi-documentary-short" : "local-hi-research",
    wordCount: fullText.split(/\s+/).length,
  };
}
