import { prisma } from "@/lib/db";
import { v1Auth, ok } from "../_shared";
import { captionFor, nextSlots } from "@/lib/queue";

export async function GET(req: Request) {
  const { user, error } = await v1Auth(req);
  if (!user) return error!;
  const url = new URL(req.url);
  const status = url.searchParams.get("status") || undefined;
  const posts = await prisma.post.findMany({
    where: { userId: user.id, ...(status ? { status } : {}) },
    orderBy: { scheduledAt: "asc" },
    take: 100,
  });
  return ok({ data: posts });
}

export async function POST(req: Request) {
  const { user, error } = await v1Auth(req);
  if (!user) return error!;
  const b = (await req.json().catch(() => ({}))) as { videoId?: string; platforms?: string[]; scheduledAt?: string };
  if (!b.videoId || !b.platforms?.length) return ok({ error: { code: "invalid_request", message: "videoId and platforms are required" } }, 400);
  const video = await prisma.video.findFirst({ where: { id: b.videoId, userId: user.id }, include: { channel: true } });
  if (!video) return ok({ error: { code: "not_found", message: "Video not found" } }, 404);
  const schedule = await prisma.schedule.findFirst({ where: { channelId: video.channelId, active: true } });
  const slots = b.scheduledAt ? [new Date(b.scheduledAt)] : schedule ? nextSlots(schedule, b.platforms.length) : [new Date(Date.now() + 3600_000)];
  const created = [];
  for (let i = 0; i < b.platforms.length; i++) {
    created.push(
      await prisma.post.create({
        data: {
          userId: user.id,
          channelId: video.channelId,
          videoId: video.id,
          platform: b.platforms[i],
          caption: captionFor(video, []),
          scheduledAt: slots[i % slots.length],
          status: schedule?.requireApproval === false ? "approved" : "needs_approval",
        },
      }),
    );
  }
  return ok({ data: created }, 201);
}
