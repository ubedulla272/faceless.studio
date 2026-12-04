/**
 * Live research adapters. Every source here is free and needs no paid key.
 *
 *   Wikipedia REST + Action API ... always available, no key
 *   Google Autocomplete ........... free public endpoint, real demand signal
 *   Google Trends RSS ............. free public feed, daily trending searches
 *   Reddit public JSON ............ free; datacenter IPs are often 403'd, so an
 *                                   optional free OAuth app makes it reliable
 *
 * Each adapter is best-effort and time-boxed: if a source is down the pipeline
 * continues with whatever it got, plus a curated fact pack for the niche.
 */

export type ResearchSource = { title: string; url: string; kind: "wikipedia" | "trends" | "reddit" | "suggest" | "curated" };
export type Research = {
  topic: string;
  summary: string;
  facts: string[];
  questions: string[];
  related: string[];
  trendSignal: string;
  sources: ResearchSource[];
  providers: string[];
  fetchedAt: string;
};

const UA = "FacelessStudio/1.0 (self-hosted research bot; contact: local)";

async function timed<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let t: ReturnType<typeof setTimeout>;
  const timeout = new Promise<null>((res) => {
    t = setTimeout(() => res(null), ms);
  });
  try {
    return await Promise.race([p, timeout]);
  } finally {
    clearTimeout(t!);
  }
}

const get = async (url: string, headers: Record<string, string> = {}, ms = 6000) =>
  timed(
    fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...headers }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    ms,
  );

/* ------------------------------------------------------------------ wikipedia */

const STOP = new Set(["the","a","an","of","to","in","on","for","and","or","is","are","why","how","what","that","this","your","you","it","its","with","by","at","from","more","most","than","then","when","who","not","no","do","does","did","be","been","was","were"]);

function contentTokens(text: string): string[] {
  // Unicode-aware: Devanagari (and other non-Latin) topics must survive.
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

export async function wikipedia(
  topic: string,
  nicheHint = "",
  lang = "en",
): Promise<{ title: string; extract: string; url: string; related: string[] } | null> {
  const host = lang.startsWith("hi") ? "hi.wikipedia.org" : "en.wikipedia.org";
  // A niche hint keeps queries like "the 3-second rule" inside the right
  // domain instead of resolving to an unrelated article (e.g. basketball).
  // MediaWiki rejects non-NFC text; Devanagari in particular must be normalised.
  const query = (nicheHint ? `${topic} ${nicheHint}` : topic).normalize("NFC");
  const search = await get(
    `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=5&origin=*`,
  );
  const hit = search?.query?.search?.[0];
  const title: string | undefined = hit?.title;
  if (!title) return null;
  const summary = await get(`https://${host}/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`);
  const extract: string = summary?.extract || "";
  const related: string[] = (search?.query?.search || []).slice(1, 5).map((s: { title: string }) => s.title);
  if (!extract) return null;

  // Relevance gate: the article must share a real content word with the topic,
  // otherwise it is a false match and would poison the script.
  const topicTokens = new Set(contentTokens(topic));
  const articleTokens = new Set(contentTokens(`${title} ${extract.slice(0, 600)}`));
  const overlap = [...topicTokens].filter((t) => articleTokens.has(t));
  if (!overlap.length) return null;

  return {
    title,
    extract,
    url: summary?.content_urls?.desktop?.page || `https://${host}/wiki/${encodeURIComponent(title)}`,
    related,
  };
}

/* ---------------------------------------------------------------- autocomplete */

export async function suggest(topic: string, lang = "en-US"): Promise<string[]> {
  const hl = lang.split("-")[0] || "en";
  topic = topic.normalize("NFC");
  const data = await get(
    `https://suggestqueries.google.com/complete/search?client=firefox&hl=${hl}&q=${encodeURIComponent(topic)}`,
  );
  if (Array.isArray(data) && Array.isArray(data[1])) return (data[1] as string[]).slice(0, 8);
  return [];
}

/* --------------------------------------------------------------------- trends */

export async function trends(geo = "US"): Promise<{ titles: string[]; url: string }> {
  const res = await timed(
    fetch(`https://trends.google.com/trending/rss?geo=${geo}`, { headers: { "User-Agent": UA }, cache: "no-store" })
      .then((r) => (r.ok ? r.text() : null))
      .catch(() => null),
    6000,
  );
  if (!res) return { titles: [], url: "" };
  const titles = [...res.matchAll(/<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/title>/g)]
    .map((m) => m[1].trim())
    .filter((t) => t && t !== "Daily Search Trends")
    .slice(0, 10);
  return { titles, url: "https://trends.google.com/trending" };
}

/* --------------------------------------------------------------------- reddit */

async function redditToken(): Promise<string | null> {
  const id = process.env.REDDIT_CLIENT_ID;
  const secret = process.env.REDDIT_CLIENT_SECRET;
  if (!id || !secret) return null;
  const body = new URLSearchParams({ grant_type: "client_credentials" });
  const res = await timed(
    fetch("https://www.reddit.com/api/v1/access_token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": UA,
      },
      body,
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    6000,
  );
  return res?.access_token ?? null;
}

export async function reddit(topic: string): Promise<{ titles: string[]; url: string } | null> {
  const token = await redditToken();
  const url = `https://${token ? "oauth." : "www."}reddit.com/search.json?q=${encodeURIComponent(topic)}&sort=top&t=year&limit=6`;
  const data = await get(url, token ? { Authorization: `Bearer ${token}` } : {});
  const children = data?.data?.children;
  if (!Array.isArray(children)) return null;
  const titles = children.map((c: { data: { title: string } }) => c.data.title).filter(Boolean);
  return { titles, url: `https://www.reddit.com/search/?q=${encodeURIComponent(topic)}` };
}

/* ---------------------------------------------------------------- curated pack */

// Written in-house from general knowledge so the offline pipeline never invents
// false specifics. Used only when live sources return little for the topic.
const CURATED: Record<string, string[]> = {
  finance: [
    "Compounding rewards time more than it rewards a big starting sum",
    "Most wealth is built from boring, automated monthly transfers",
    "Lifestyle inflation can erase every raise without you noticing",
    "An emergency fund buys options before it buys returns",
  ],
  "side-hustles": [
    "The first €100 online usually comes from a skill someone already has",
    "Digital products sell once and repeat, services sell hours",
    "Most side hustles fail from inconsistent weeks, not bad ideas",
    "A two-week test beats a two-month plan",
  ],
  productivity: [
    "Deep work needs a start ritual more than it needs motivation",
    "Open loops cost more energy than the work itself",
    "Time blocking works because decisions are front-loaded",
    "A weekly review is the maintenance schedule for any system",
  ],
  psychology: [
    "The brain predicts and prefers the familiar over the accurate",
    "Attention is drawn to what is unresolved",
    "Behaviour change usually follows identity change, not the reverse",
    "Stress narrows options until a pause restores them",
  ],
  stoicism: [
    "Focus is a budget you spend, and most of it goes to things outside your control",
    "Mornings decide the tone of the day more often than motivation does",
    "The obstacle is information about what to do next",
    "Discipline is choosing the long over the loud",
  ],
  "tech-ai": [
    "Language models predict the next token, not the truth",
    "Agents turn text into actions, so permissions become the real risk",
    "A free open model is usually enough for a text task",
    "Speed of iteration beats size of the first version",
  ],
  "science-facts": [
    "Small changes in one variable produce large effects in complex systems",
    "Measurement usually changes what is measured",
    "Nature optimises for energy, and beauty is often the side effect",
    "Scale is unintuitive: doubling is rarely twice as hard",
  ],
  history: [
    "Most turning points were decided by logistics, not speeches",
    "Technology spreads faster than the rules around it",
    "Trade routes move ideas before they move goods",
    "What gets written down survives, and survivors write the record",
  ],
  "health-fitness": [
    "Progressive overload beats variety for strength",
    "Recovery is part of the training, not a break from it",
    "Consistency over months outranks intensity over weeks",
    "Sleep quality shapes recovery more than supplements do",
  ],
  nutrition: [
    "Protein and fibre keep you full longer than willpower does",
    "Ultra-processed food is engineered for speed of eating",
    "The best diet is repeated, not optimised",
    "Hydration affects focus before it affects thirst",
  ],
  sleep: [
    "A consistent wake time anchors your whole sleep rhythm",
    "Caffeine has a half-life of around five hours",
    "Light in the morning sets the clock that decided tonight's sleep",
    "Cool, dark and quiet still outperform gadgets",
  ],
  relationships: [
    "Listening to understand lands differently than listening to reply",
    "Small repairs matter more than never having conflict",
    "Boundaries are clarity, not punishment",
    "Consistency builds trust faster than grand gestures",
  ],
  motivation: [
    "Action creates motivation more reliably than motivation creates action",
    "Identity-based habits outlast goal-based ones",
    "Discipline is easiest where friction is lowest",
    "Boring repetition is the actual skill",
  ],
  business: [
    "Distribution beats product quality when both are good",
    "Unit economics decide what scaling actually does",
    "A moat usually comes from switching costs, not features",
    "Price is a signal before it is a number",
  ],
  marketing: [
    "The first three seconds decide the next thirty",
    "Specific proof beats general claims",
    "Positioning is what you are compared to, not what you say",
    "Distribution repeats the message; the message has to be worth it",
  ],
  crypto: [
    "A blockchain is a ledger many people keep copies of",
    "Self-custody moves risk from a company to you",
    "Fees and liquidity decide whether a niche idea works",
    "Most tokens solve the same problem as a database, with new risks",
  ],
  "real-estate": [
    "Cash flow and appreciation are different bets",
    "Small deal costs multiply your first year",
    "Location is a proxy for future demand",
    "Leverage magnifies results in both directions",
  ],
  travel: [
    "Shoulder season offers the same places at a lower price",
    "Airports are expensive; the rail station rarely is",
    "One bag removes most travel friction",
    "Slow travel trades quantity for memory",
  ],
  "food-recipes": [
    "Salting early changes texture, not just taste",
    "A hot pan and a dry surface create flavour",
    "Five ingredients force better decisions",
    "Prep once, eat three times",
  ],
  "diy-home": [
    "Prep and masking take longer than the painting",
    "Most failures are about the wall, not the paint",
    "The right tool list saves a return trip",
    "Small lighting changes read like a renovation",
  ],
  nature: [
    "Nature shares resources through networks we rarely see",
    "Survival strategies favour efficiency over strength",
    "Ecosystems recover in stages, not instantly",
    "Biodiversity is resilience",
  ],
  space: [
    "Light years are distance, not time, and that difference matters",
    "The clearest image of space is also the oldest",
    "Gravity is the architect of everything visible",
    "Voyager is still the furthest object we built",
  ],
  "true-crime": [
    "Cases are usually broken by records, not confessions",
    "Evidence chains matter more than evidence",
    "Criminal behaviour leaves patterns in data",
    "Cold cases go hot when a tool gets cheaper",
  ],
  "mystery-facts": [
    "Most mysteries are gaps in records, not impossible events",
    "Explanations should fit all evidence, not some",
    "A good claim creates a testable prediction",
    "What is unknown is often just unmeasured",
  ],
  gaming: [
    "Action in the first ten seconds decides most sessions",
    "Game loops are habits with a reward schedule",
    "Constraints create creativity, and clarity creates fun",
    "Difficulty is a pacing tool",
  ],
  sports: [
    "Marginal gains compound across a season",
    "Recovery quality shows up before performance drops",
    "Data reveals what the eye misses under fatigue",
    "Set pieces are where practice beats talent",
  ],
  pets: [
    "Behaviour is communication before it is a problem",
    "Consistency trains faster than treats",
    "Play is the cheapest enrichment",
    "Environment changes behaviour",
  ],
  "books-ideas": [
    "Ideas stick when they are one sentence long",
    "Reading changes how you see before it changes what you do",
    "Systems beat goals when motivation dips",
    "Notes are useless until they are revisited",
  ],
};

const NICHE_HINT: Record<string, string> = {
  finance: "personal finance",
  "side-hustles": "side hustle business",
  productivity: "productivity",
  psychology: "psychology",
  stoicism: "stoicism philosophy",
  "tech-ai": "artificial intelligence technology",
  "science-facts": "science",
  history: "history",
  "health-fitness": "fitness training",
  nutrition: "nutrition diet",
  sleep: "sleep health",
  relationships: "relationship psychology",
  motivation: "motivation habits",
  business: "business strategy",
  marketing: "marketing advertising",
  crypto: "cryptocurrency blockchain",
  "real-estate": "real estate",
  travel: "travel",
  "food-recipes": "cooking food",
  "diy-home": "home improvement",
  nature: "nature biology",
  space: "astronomy space",
  "true-crime": "criminal investigation",
  "mystery-facts": "mystery",
  gaming: "video games",
  sports: "sport training",
  pets: "pets animal behaviour",
  "books-ideas": "book ideas",
};

function sentences(extract: string): string[] {
  return extract
    .replace(/\s+/g, " ")
    // Devanagari uses the danda ("।") as a full stop.
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 40 && s.length < 300);
}

export async function research(topic: string, nicheKey = "custom", lang = "en-US"): Promise<Research> {
  const nicheName = NICHE_HINT[nicheKey] || "";
  const wikiLang = lang.split("-")[0] || "en";
  const geo = wikiLang === "hi" ? "IN" : "US";
  const [wiki, sugg, tr, rd] = await Promise.all([
    wikipedia(topic, wikiLang === "en" ? nicheName : "", wikiLang),
    suggest(topic, lang),
    trends(geo),
    wikiLang === "en" ? reddit(topic) : Promise.resolve(null),
  ]);

  const facts: string[] = [];
  if (wiki) facts.push(...sentences(wiki.extract).slice(0, 4));
  if (wikiLang === "en") facts.push(...(CURATED[nicheKey] || []).slice(0, 3));
  const topicTokens = new Set(contentTokens(topic));
  const scored = [...new Set(facts.map((f) => f.replace(/\[[0-9]+\]/g, "").trim()))].map((f) => {
    const toks = contentTokens(f);
    return { f, score: toks.filter((t) => topicTokens.has(t)).length };
  });
  scored.sort((a, b) => b.score - a.score);
  const uniqueFacts = scored.slice(0, 7).map((s) => s.f);

  const trendHit = tr.titles.find((t) => topic.toLowerCase().split(" ").some((w) => w.length > 3 && t.toLowerCase().includes(w)));
  const providers = [
    wiki ? "wikipedia" : null,
    sugg.length ? "google-autocomplete" : null,
    tr.titles.length ? "google-trends-rss" : null,
    rd ? "reddit" : null,
  ].filter(Boolean) as string[];

  return {
    topic,
    summary: wiki?.extract || uniqueFacts[0] || (wikiLang === "hi" ? `${topic} पर एक छोटा वीडियो।` : `A short explainer about ${topic}.`),
    facts: uniqueFacts.length
      ? uniqueFacts
      : [wikiLang === "hi" ? `${topic} एक ऐसा विषय है जिसे समझना ज़रूरी है।` : `${topic} is a topic people keep asking about for a reason.`],
    questions: [...new Set([...sugg, ...(rd?.titles || []).map((t) => t.replace(/^\[.+\]\s*/, ""))])].slice(0, 8),
    related: wiki?.related?.slice(0, 4) || [],
    trendSignal: trendHit
      ? `Trending today on Google US: "${trendHit}"`
      : tr.titles.length
        ? "Google Trends feed reachable, no direct match for this topic today"
        : "Trends feed unavailable right now",
    sources: [
      ...(wiki ? [{ title: wiki.title, url: wiki.url, kind: "wikipedia" as const }] : []),
      ...(tr.titles.length ? [{ title: "Google Trends (US daily)", url: tr.url, kind: "trends" as const }] : []),
      ...(rd ? [{ title: "Reddit top posts", url: rd.url, kind: "reddit" as const }] : []),
      ...(sugg.length ? [{ title: "Google Autocomplete", url: `https://www.google.com/search?q=${encodeURIComponent(topic)}`, kind: "suggest" as const }] : []),
      { title: "Curated fact pack", url: "", kind: "curated" as const },
    ],
    providers,
    fetchedAt: new Date().toISOString(),
  };
}
