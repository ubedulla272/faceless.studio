import { LLM_PROVIDERS } from "./config";

/**
 * LLM adapter. All three providers have free tiers and no card is required.
 * With no key configured, every caller falls back to the deterministic local
 * writer in script.ts, so the product never blocks on an API key.
 */

export type LLMResult<T> = { data: T; provider: string; model: string } | null;

const TIMEOUT = 45_000;

async function post(url: string, headers: Record<string, string>, body: unknown) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.warn(`[llm] ${url} -> ${res.status} ${text.slice(0, 200)}`);
      return null;
    }
    return (await res.json()) as Record<string, unknown>;
  } catch (e) {
    console.warn(`[llm] request failed: ${(e as Error).message}`);
    return null;
  } finally {
    clearTimeout(t);
  }
}

function extractJson(text: string): unknown {
  const cleaned = text.replace(/^```(?:json)?/m, "").replace(/```$/m, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function llmJSON<T>(system: string, user: string, temperature = 0.85): Promise<LLMResult<T>> {
  for (const p of LLM_PROVIDERS()) {
    let raw: string | null = null;
    if (p.key === "groq" || p.key === "openrouter") {
      const base = p.key === "groq" ? "https://api.groq.com/openai/v1/chat/completions" : "https://openrouter.ai/api/v1/chat/completions";
      const key = p.key === "groq" ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY;
      const data = await post(base, { Authorization: `Bearer ${key}` }, {
        model: p.model,
        temperature,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      });
      raw = (data?.choices as { message?: { content?: string } }[] | undefined)?.[0]?.message?.content ?? null;
    } else if (p.key === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${p.model}:generateContent?key=${process.env.GEMINI_API_KEY}`;
      const data = await post(url, {}, {
        contents: [{ role: "user", parts: [{ text: `${system}\n\n${user}` }] }],
        generationConfig: { temperature, responseMimeType: "application/json" },
      });
      raw =
        (data?.candidates as { content?: { parts?: { text?: string }[] } }[] | undefined)?.[0]?.content?.parts?.[0]?.text ?? null;
    }
    if (!raw) continue;
    const parsed = extractJson(raw);
    if (parsed) return { data: parsed as T, provider: p.key, model: p.model };
  }
  return null;
}

export function llmAvailable() {
  return LLM_PROVIDERS().length > 0;
}
