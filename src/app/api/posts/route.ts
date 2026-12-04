import { z } from "zod";
import { prisma, parseJson } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";
import { captionFor, nextSlots } from "@/lib/queue";
import { NICHE_MAP } from "@/lib/presets";

const schema = z.object({
  videoId: z.string(),
  platforms: z.array(z.string()).min(1),
  scheduleMode: z.enum(["next-slot", "now", "manual"]).default("next-slot"),
  scheduledAt: z.string().optional(),
  caption: z.string().max(2200).optional(),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = schema.parse(await req.json());
    const video = await prisma.video.findFirstOrThrow({ where: { id: body.videoId, userId: user.id }, include: { channel: true } });

    const schedule = await prisma.schedule.findFirst({ where: { channelId: video.channelId, active: true } });

    let slots: Date[];
    if (body.scheduleMode === "now") {
      slots = [new Date()];
    } else if (body.scheduleMode === "manual" && body.scheduledAt) {
      slots = [new Date(body.scheduledAt)];
    } else if (schedule) {
      slots = nextSlots(schedule, body.platforms.length);
    } else {
      // no schedule yet: spread across the next evenings
      slots = body.platforms.map((_, i) => {
        const d = new Date();
        d.setDate(d.getDate() + i);
        d.setHours(18, 0, 0, 0);
        return d;
      });
    }
    if (!slots.length) slots = [new Date(Date.now() + 3600_000)];

    const niche = NICHE_MAP[video.channel.nicheKey];
    const caption = body.caption || captionFor(video, niche?.hashtags || ["#shorts"]);

    const posts = [];
    for (let i = 0; i < body.platforms.length; i++) {
      const platform = body.platforms[i];
      const scheduledAt = slots[i % slots.length];
      const requiresApproval = schedule ? schedule.requireApproval : true;
      posts.push(
        await prisma.post.create({
          data: {
            userId: user.id,
            channelId: video.channelId,
            videoId: video.id,
            scheduleId: schedule?.id,
            platform,
            caption,
            scheduledAt,
            status: requiresApproval ? "needs_approval" : "approved",
          },
        }),
      );
    }
    return json({ posts }, 201);
  } catch (e) {
    return handleError(e);
  }
}

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const posts = await prisma.post.findMany({
      where: { userId: user.id, ...(status ? { status } : {}) },
      orderBy: { scheduledAt: "asc" },
      include: { video: { select: { title: true, thumbPath: true } }, channel: { select: { name: true } } },
      take: 200,
    });
    return json({ posts });
  } catch (e) {
    return handleError(e);
  }
}
