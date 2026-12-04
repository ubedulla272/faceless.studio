import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";
import { NICHE_MAP, VOICES, CAPTION_MAP, MUSIC_TRACKS, STYLES } from "@/lib/presets";

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const channels = await prisma.channel.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } });
    return json({ channels });
  } catch (e) {
    return handleError(e);
  }
}

const schema = z.object({
  name: z.string().min(1).max(60),
  handle: z.string().max(40).optional(),
  nicheKey: z.string().default("custom"),
  nichePrompt: z.string().min(3).max(600),
  stylePreset: z.string().default("cinematic"),
  voiceId: z.string().default("en-US-AriaNeural"),
  language: z.string().default("en-US"),
  captionStyle: z.string().default("bold-yellow"),
  musicTrack: z.string().default("ambient-focus"),
  targetSeconds: z.number().int().min(15).max(90).default(35),
  platforms: z.array(z.string()).default(["youtube"]),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = schema.parse(await req.json());
    if (!NICHE_MAP[body.nicheKey] && body.nicheKey !== "custom") throw new Error("Unknown niche");
    if (!VOICES.find((v) => v.id === body.voiceId)) throw new Error("Unknown voice");
    if (!CAPTION_MAP[body.captionStyle]) throw new Error("Unknown caption style");
    if (!STYLES[body.stylePreset as keyof typeof STYLES]) throw new Error("Unknown visual style");
    if (!MUSIC_TRACKS.find((m) => m.key === body.musicTrack)) throw new Error("Unknown music track");

    const count = await prisma.channel.count({ where: { userId: user.id } });
    const limit = user.plan === "free" ? 1 : user.plan === "creator" ? 5 : 999;
    if (count >= limit) throw new Error(`Your plan allows ${limit} channel${limit > 1 ? "s" : ""} — upgrade for more`);

    const channel = await prisma.channel.create({
      data: {
        userId: user.id,
        name: body.name,
        handle: body.handle || null,
        nicheKey: body.nicheKey,
        nichePrompt: body.nichePrompt,
        stylePreset: body.stylePreset,
        voiceId: body.voiceId,
        language: body.language,
        captionStyle: body.captionStyle,
        musicTrack: body.musicTrack,
        targetSeconds: body.targetSeconds,
        platforms: body.platforms.join(","),
      },
    });
    return json({ channel }, 201);
  } catch (e) {
    return handleError(e);
  }
}
