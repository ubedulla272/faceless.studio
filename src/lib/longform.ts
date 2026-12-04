import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { PATHS } from "./config";
import { alignWords, probeDuration, type Word } from "./tts";
import type { MapScene } from "./maps";

const run = promisify(execFile);

/**
 * Long-form map documentaries.
 *
 * A 5-minute map video is not one 300-second camera move — it is a sequence of
 * chapters, each with its own geography, its own camera path and its own
 * narration block. This module owns that structure:
 *
 *   chapters -> per-chapter TTS (real durations) -> one joined voice track,
 *   word timings shifted per chapter -> a storyboard the map renderer follows.
 *
 * Everything stays on the free stack: edge-tts for voice, Pillow for the map,
 * FFmpeg for the join. No LLM key is needed — the chapters are written content
 * like any other bundled asset.
 */

export type DocChapter = {
  title: string;
  kicker: string;
  text: string;
  scene: MapScene & { chapter: number };
};

const GAP_SEC = 0.55;
const WORDS_PER_SEC_HI = 2.3;

/** India, told through the map: eleven chapters, ~5 minutes of Hindi. */
export const INDIA_CHAPTERS: DocChapter[] = [
  {
    title: "भारत",
    kicker: "नक्शे की कहानी",
    text:
      "भारत का नक्शा देखिए। तीन तरफ़ पानी, उत्तर में दुनिया की सबसे ऊँची पर्वत श्रृंखला, और बीच में एक विशाल मैदान। सात हज़ार पाँच सौ किलोमीटर से ज़्यादा का समुद्री किनारा, और दो अलग-अलग द्वीप समूह। यह आकार इतना बड़ा है कि इसे देश कम, उपमहाद्वीप ज़्यादा कहा जाता है। अगले पाँच मिनट में हम नक्शे की एक-एक लकीर खोलेंगे।",
    scene: { chapter: 1, focus: "IND", center: [22, 82], span: 32, tag: "भारत" },
  },
  {
    title: "उत्तर की दीवार",
    kicker: "हिमालय",
    text:
      "पहले उत्तर वाली दीवार। हिमालय लगभग पाँच करोड़ साल पहले बना, जब भारतीय प्लेट टकराकर यूरेशिया से चढ़ गई। आज भी यह हर साल कुछ मिलीमीटर ऊपर उठ रहा है। इस दीवार का सबसे बड़ा काम है गर्मी और ठंड रोकना — मध्य एशिया की बर्फीली हवाएँ दक्षिण की ओर नहीं आ पातीं। इसीलिए उत्तर भारत की सर्दियाँ उसकी अक्षांश रेखा से जितनी भीषण उम्मीद की जाती है, उतनी होती नहीं।",
    scene: {
      chapter: 2,
      focus: "IND,NPL,BTN",
      center: [30, 84],
      span: 24,
      route: "35.5,74.5;32,80;29,86;27.8,93",
      label: "हिमालय",
      tag: "हिमालय",
    },
  },
  {
    title: "मानसून",
    kicker: "बारिश का तंत्र",
    text:
      "हिमालय दूसरा काम भी करता है — वह बारिश को रोकता है। गर्मियों में हिंद महासागर से नम हवा आती है, हिमालय से टकराकर ऊपर उठती है, ठंडी होती है, और बरस जाती है। इसीलिए तिब्बत के उस पार ठंडा सूखा रेगिस्तान है। भारत की खेती और नदियाँ इसी मानसून पर टिकी हैं — यह कुछ हफ़्ते देर से आए, तो पूरा साल बदल जाता है।",
    scene: {
      chapter: 3,
      focus: "IND",
      center: [18, 78],
      span: 30,
      route: "9,76;15,77;21,80;26,86",
      label: "नमी का रास्ता",
      tag: "मानसून",
    },
  },
  {
    title: "थार",
    kicker: "रेगिस्तान",
    text:
      "अब पश्चिम में झाँकिए। अरावली की पहाड़ियों के पार थार का रेगिस्तान है — इतना सूखा कि बारिश का इंतज़ार सालों तक चल सकता है। यहाँ पानी नहीं बचता, क्योंकि समुद्र से आने वाली नमी इतनी दूर चलते-चलते हार जाती है। जब कभी मानसून कमज़ोर रहता है, सूखा सबसे पहले यहीं दिखता है, और उसका असर देश की कीमतों और राजनीति तक पहुँच जाता है।",
    scene: { chapter: 4, focus: "IND,PAK", center: [26, 72.5], span: 12, pin: "27.0,71.0", label: "थार", tag: "थार" },
  },
  {
    title: "गंगा का मैदान",
    kicker: "आबादी का केंद्र",
    text:
      "हिमालय के पैरों से समुद्र तक एक विशाल उपजाऊ मैदान फैला है, जो तीन नदियों — सिंधु, गंगा और ब्रह्मपुत्र — के लाए हुए कीचड़ से बना है। दुनिया के किसी भी बड़े इलाके में इतने लोग नहीं रहते जितने यहाँ रहते हैं। यही मैदान हर बड़े साम्राज्य का केंद्र रहा। मौर्यों से लेकर मुग़लों और ब्रिटिश राज तक, राजधानियाँ इसी लकीर पर बनीं।",
    scene: {
      chapter: 5,
      focus: "IND,NPL",
      center: [26, 82.5],
      span: 13,
      route: "29.5,77.5;27.5,81;25,85;23.5,88.5",
      label: "गंगा का मैदान",
      tag: "उपजाऊ मैदान",
    },
  },
  {
    title: "डेक्कन का पठार",
    kicker: "काली मिट्टी",
    text:
      "दक्षिण में यह विस्तृत पठार डेक्कन है। लगभग छह करोड़ साठ लाख साल पहले यहाँ ज्वालामुखी फटे थे, और उनकी काली लावा से बनी मिट्टी आज कपास की जड़ है। और नदियों की दिशा देखिए। पश्चिमी घाट का पानी शुरू होता है सागर से सिर्फ़ साठ से सौ किलोमीटर दूर, पर अधिकतर नदियाँ मुड़कर हज़ार किलोमीटर पूरब, बंगाल की खाड़ी में गिरती हैं।",
    scene: { chapter: 6, focus: "IND", center: [17.5, 77.5], span: 16, pin: "17.5,76.5", label: "डेक्कन", tag: "डेक्कन" },
  },
  {
    title: "पश्चिमी घाट",
    kicker: "बारिश की दीवार",
    text:
      "पश्चिमी घाट एक और दीवार है, बस छोटी और हरी। यह समुद्र किनारे के साथ लगभग हज़ार छह सौ किलोमीटर चलती है, और पानी से आने वाली हर हवा को रोक लेती है। इसीलिए घाट के पश्चिम में दुनिया की सबसे भारी बारिश होती है, और ठीक पीछे सिर्फ़ सौ किलोमीटर दूर सूखा इलाक़ा शुरू हो जाता है। यही घाट दक्षिण की नदियों का जन्मस्थान है।",
    scene: { chapter: 7, focus: "IND", center: [15, 74.5], span: 12, pin: "15,74.2", label: "पश्चिमी घाट", tag: "पश्चिमी घाट" },
  },
  {
    title: "सिलीगुड़ी कॉरिडोर",
    kicker: "पूर्वोत्तर का दरवाज़ा",
    text:
      "पूर्वोत्तर के सात राज्य इतने अलग हैं कि लगते हैं कोई दूसरा देश हों। और उन्हें मुख्य भारत से जोड़ती है एक पतली सी ज़मीन — सिलीगुड़ी कॉरिडोर, नेपाल और बांग्लादेश के बीच बमुश्किल अट्ठाईस किलोमीटर चौड़ी। इसकी एक तरफ़ भूटान है, दूसरी तरफ़ बांग्लादेश। इसी पतली गर्दन के कारण पूर्वोत्तर को भारत का सबसे नाज़ुक हिस्सा माना जाता है।",
    scene: {
      chapter: 8,
      focus: "IND",
      center: [26.6, 88.3],
      span: 6.5,
      pin: "26.68,88.42",
      label: "28 किमी",
      tag: "सिलीगुड़ी कॉरिडोर",
    },
  },
  {
    title: "तट और बंदरगाह",
    kicker: "व्यापार का रास्ता",
    text:
      "भारत का समुद्री किनारा दो तरह का है। पश्चिमी तट पतला, लैगून और बैकवाटर वाला। पूर्वी तट चौड़ा, जहाँ नदियाँ डेल्टा बनाती हैं। सदियों तक मानसून की हवा बदलने के साथ ही जहाज़ आते-जाते थे — मसाला, कपड़ा, सोना। आज भी देश का ज़्यादातर विदेशी व्यापार समुद्र से चलता है, और बारह बड़े बंदरगाह इसी किनारे पर खड़े हैं।",
    scene: {
      chapter: 9,
      focus: "IND",
      center: [16, 78],
      span: 18,
      pins: [
        { at: "19.07,72.88", label: "मुंबई" },
        { at: "13.08,80.27", label: "चेन्नई" },
      ],
      tag: "तट",
    },
  },
  {
    title: "द्वीप",
    kicker: "समुद्र में निगरानी",
    text:
      "और नक्शे पर बचे हैं दो द्वीप समूह। अंडमान-निकोबार के पाँच सौ से ज़्यादा द्वीप मलक्का जलडमरूमध्य से सिर्फ़ डेढ़ सौ किलोमीटर दूर हैं — यानी दुनिया के सबसे व्यस्त व्यापार रास्ते की निगरानी भारत के पास है। दूसरी तरफ़ लक्षद्वीप के छत्तीस द्वीप, जिनमें बस दस पर लोग रहते हैं। इन द्वीपों की वजह से भारत का समुद्री हिस्सा ज़मीन से लगभग दोगुना है।",
    scene: {
      chapter: 10,
      focus: "IND",
      center: [12, 85],
      span: 30,
      pins: [
        { at: "11.7,92.7", label: "अंडमान" },
        { at: "10.56,72.64", label: "लक्षद्वीप" },
      ],
      tag: "द्वीप",
    },
  },
  {
    title: "नक्शा कारण है",
    kicker: "समापन",
    text:
      "इसलिए भारत का नक्शा देखें तो एक तस्वीर न देखिए। उत्तर की दीवार ने बारिश तय की, मैदान ने साम्राज्यों को जगह दी, रेगिस्तान ने सीमाएँ खींचीं, और समुद्र ने व्यापार का रास्ता खोला। राजनीति बदलती रहती है, पर ये लकीरें हज़ारों साल से एक ही कहानी दोहरा रही हैं। नक्शा सिर्फ़ इतिहास नहीं है — नक्शा कारण है।",
    scene: { chapter: 11, focus: "IND", center: [22, 82], span: 32, tag: "भारत" },
  },
];

export function indiaChapters(language: string): DocChapter[] | null {
  return /^hi/i.test(language) ? INDIA_CHAPTERS : null;
}

/** A Script-shaped record so the library and the DB stay uniform. */
export function docScript(chapters: DocChapter[]) {
  const fullText = chapters.map((c) => c.text).join(" ");
  return {
    title: "भारत का नक्शा — पाँच मिनट में पूरा भूगोल",
    hook: chapters[0].text.slice(0, 120),
    beats: chapters.map((c) => `${c.title}: ${c.text}`),
    payoff: chapters[chapters.length - 1].text,
    cta: "",
    fullText,
    hashtags: ["#भारत", "#नक्शा", "#भूगोल", "#india"],
    brollQueries: ["india map", "geography"],
    provider: "local-hi-documentary",
    wordCount: fullText.split(/\s+/).length,
  };
}

export type DocVoice = {
  audioPath: string;
  words: Word[];
  durationSec: number;
  starts: number[];
  engine: string;
  chapters: number;
};

/**
 * Voices each chapter separately, then joins them into one track with a short
 * breath between chapters. Real edge-tts durations decide where every map
 * scene starts — so narration and camera never drift apart.
 */
export async function synthesizeDoc(opts: {
  chapters: DocChapter[];
  voice: string;
  workDir: string;
  onChapter?: (index: number, seconds: number) => void;
}): Promise<DocVoice> {
  const { chapters, voice, workDir } = opts;
  await fs.mkdir(workDir, { recursive: true });
  const gapPath = path.join(workDir, "doc-gap.mp3");
  await run("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
    "-t", GAP_SEC.toFixed(2), "-codec:a", "libmp3lame", "-b:a", "96k", gapPath]);

  const parts: string[] = [];
  const words: Word[] = [];
  const starts: number[] = [];
  let cursor = 0;
  let engine = "edge-tts";

  for (let i = 0; i < chapters.length; i += 1) {
    const base = path.join(workDir, `doc-${String(i + 1).padStart(2, "0")}`);
    const txt = `${base}.txt`;
    const mp3 = `${base}.mp3`;
    const json = `${base}.json`;
    await fs.writeFile(txt, chapters[i].text, "utf8");

    let duration = 0;
    let chapterWords: Word[] = [];
    try {
      await run(
        process.env.EDGE_TTS_PYTHON || "python3",
        [path.join(PATHS.root, "scripts", "tts_edge.py"), txt, voice, mp3, json, "+6%", "+0Hz"],
        { timeout: 180_000, maxBuffer: 1024 * 1024 * 8 },
      );
      duration = await probeDuration(mp3);
      const payload = JSON.parse(await fs.readFile(json, "utf8")) as { words?: Word[] };
      chapterWords = payload.words || [];
    } catch (e) {
      console.warn(`[longform] chapter ${i + 1} voice failed:`, (e as Error).message);
    }

    if (!duration) {
      // Voice service down: keep the video watchable with a silent chapter.
      engine = "silent-fallback";
      duration = Math.max(8, chapters[i].text.split(/\s+/).length / WORDS_PER_SEC_HI + 0.8);
      await run("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
        "-t", duration.toFixed(2), "-codec:a", "libmp3lame", "-b:a", "96k", mp3]);
    }
    if (!chapterWords.length) chapterWords = alignWords(chapters[i].text, duration);

    starts.push(round(cursor));
    for (const w of chapterWords) {
      words.push({ w: w.w, start: round(cursor + w.start), end: round(cursor + w.end) });
    }
    cursor += duration;
    parts.push(mp3);
    if (i < chapters.length - 1) {
      parts.push(gapPath);
      cursor += GAP_SEC;
    }
    opts.onChapter?.(i, duration);
  }

  const listFile = path.join(workDir, "doc-list.txt");
  await fs.writeFile(listFile, parts.map((p) => `file '${path.resolve(p)}'`).join("\n"), "utf8");
  const audioPath = path.join(workDir, "voice.mp3");
  await run("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listFile,
    "-c:a", "libmp3lame", "-b:a", "128k", audioPath], { timeout: 180_000, maxBuffer: 1024 * 1024 * 8 });

  const measured = await probeDuration(audioPath);
  return {
    audioPath,
    words,
    durationSec: measured || cursor,
    starts,
    engine,
    chapters: chapters.length,
  };
}

/** Timed storyboard: each chapter becomes a scene the map renderer draws. */
export function buildDocStoryboard(opts: {
  chapters: DocChapter[];
  starts: number[];
  durationSec: number;
  fps?: number;
}) {
  const { chapters, starts, durationSec } = opts;
  const scenes = chapters.map((c, i) => {
    const start = i === 0 ? 0 : Math.max(0, starts[i] - 0.28);
    const end = i === chapters.length - 1 ? durationSec + 0.6 : starts[i + 1] - 0.28;
    return {
      start: round(start),
      end: round(end),
      center: c.scene.center,
      span: c.scene.span,
      focus: c.scene.focus,
      pin: c.scene.pin,
      pins: c.scene.pins,
      route: c.scene.route,
      label: c.scene.label,
      tag: c.scene.tag,
      title: c.title,
      kicker: c.kicker,
      chapter: c.scene.chapter,
    };
  });
  return { duration: round(durationSec + 0.6), fps: opts.fps || 24, scenes };
}

const round = (n: number) => Math.round(n * 1000) / 1000;
