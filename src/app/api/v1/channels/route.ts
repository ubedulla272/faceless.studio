import { prisma } from "@/lib/db";
import { v1Auth, ok, fail } from "../_shared";
import { createGenerationJob } from "@/lib/pipeline";
import { NICHE_MAP } from "@/lib/presets";

export async function GET(req: Request) {
  const { user, error } = await v1Auth(req);
  if (!user) return error!;
  const channels = await prisma.channel.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } });
  return ok({ data: channels });
}

export async function POST(req: Request) {
  const { user, error } = await v1Auth(req);
  if (!user) return error!;
  const b = (await req.json().catch(() => ({}))) as Record<string, string | number>;
  if (!b.name) return fail(400, "invalid_request", "name is required");
  const channel = await prisma.channel.create({
    data: {
      userId: user.id,
      name: String(b.name).slice(0, 60),
      nicheKey: NICHE_MAP[String(b.nicheKey)] ? String(b.nicheKey) : "custom",
      nichePrompt: String(b.nichePrompt || NICHE_MAP[String(b.nicheKey)]?.angle || "Explain one useful idea clearly.").slice(0, 600),
      stylePreset: String(b.stylePreset || "cinematic"),
      voiceId: String(b.voiceId || "en-US-AriaNeural"),
      captionStyle: String(b.captionStyle || "bold-yellow"),
      musicTrack: String(b.musicTrack || "ambient-focus"),
      targetSeconds: Number(b.targetSeconds || 35),
      platforms: String(b.platforms || "youtube"),
    },
  });
  return ok({ data: channel }, 201);
}
