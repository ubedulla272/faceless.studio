import { prisma } from "@/lib/db";
import { v1Auth, ok } from "../_shared";

export async function GET(req: Request) {
  const { user, error } = await v1Auth(req);
  if (!user) return error!;
  const url = new URL(req.url);
  const channelId = url.searchParams.get("channelId") || undefined;
  const limit = Math.min(100, Number(url.searchParams.get("limit") || 20));
  const videos = await prisma.video.findMany({
    where: { userId: user.id, ...(channelId ? { channelId } : {}) },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, title: true, status: true, durationSec: true, mp4Path: true, thumbPath: true, views: true, channelId: true, createdAt: true },
  });
  return ok({ data: videos, meta: { count: videos.length } });
}
