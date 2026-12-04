import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { synthesize } from "@/lib/tts";
import { PATHS, publicUrl } from "@/lib/config";
import { requireAuth, handleError } from "@/lib/api";

const SAMPLE: Record<string, string> = {
  en: "Here is what most people get wrong about compounding. It is not about the size of the start, it is about how long the money stays in the game.",
  es: "Esto es lo que casi nadie te cuenta sobre el interés compuesto. No se trata del monto inicial, sino del tiempo que el dinero sigue trabajando.",
  fr: "Voici ce que presque personne ne vous dit sur les intérêts composés. Ce n'est pas le montant de départ qui compte, c'est la durée.",
  de: "Das ist, was die meisten über Zinseszins falsch verstehen. Es geht nicht um den Startbetrag, sondern darum, wie lange das Geld arbeitet.",
  pt: "É isto que quase ninguém te conta sobre juros compostos. Não é o valor inicial, é o tempo que o dinheiro fica trabalhando.",
  it: "Ecco cosa quasi nessuno ti dice sull'interesse composto. Non conta la cifra iniziale, conta quanto tempo il denaro resta investito.",
  hi: "यही बात लोग कंपाउंडिंग के बारे में नहीं जानते। शुरुआत की रकम नहीं, पैसे के रुकने का समय मायने रखता है।",
  ja: "複利についてほとんどの人が誤解しています。大切なのは最初の金額ではなく、お金が動き続ける時間です。",
  ko: "복리에 대해 대부분이 오해합니다. 중요한 것은 시작 금액이 아니라 돈이 머무는 시간입니다.",
};

export async function POST(req: Request) {
  try {
    await requireAuth(req);
    const { voice } = (await req.json()) as { voice?: string };
    if (!voice) return NextResponse.json({ error: "voice required" }, { status: 400 });
    const lang = voice.split("-").slice(0, 1)[0] || "en";
    const text = SAMPLE[lang] || SAMPLE.en;
    const dir = path.join(PATHS.uploads, "voice-previews");
    await fs.mkdir(path.join(dir, voice), { recursive: true });
    const out = await synthesize({ text, voice, outDir: path.join(dir, voice) });
    // synthesize writes voice.mp3 in the shared dir; copy to a per-voice name
    const dest = path.join(dir, `${voice}.mp3`);
    await fs.copyFile(out.audioPath, dest);
    return NextResponse.json({ url: publicUrl(dest), durationSec: out.durationSec, engine: out.engine });
  } catch (e) {
    return handleError(e);
  }
}
