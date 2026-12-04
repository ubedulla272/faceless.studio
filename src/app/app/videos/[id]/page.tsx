import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { VideoWorkspace } from "@/components/video-workspace";

export const dynamic = "force-dynamic";

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const video = await prisma.video.findFirst({
    where: { id, userId: user.id },
    include: { versions: { orderBy: { number: "asc" } }, channel: true },
  });
  if (!video) notFound();
  const posts = await prisma.post.findMany({ where: { videoId: id }, orderBy: { scheduledAt: "asc" } });

  return (
    <VideoWorkspace
      video={{
        id: video.id,
        title: video.title,
        topic: video.topic,
        hook: video.hook,
        status: video.status,
        durationSec: video.durationSec,
        mp4Path: video.mp4Path,
        thumbPath: video.thumbPath,
        views: video.views,
        likes: video.likes,
        createdAt: video.createdAt.toISOString(),
        scriptJson: video.scriptJson,
        researchJson: video.researchJson,
        optionsJson: video.optionsJson,
        versions: video.versions.map((v) => ({ id: v.id, number: v.number, mp4Path: v.mp4Path, createdAt: v.createdAt.toISOString() })),
        channel: { id: video.channel.id, name: video.channel.name, platforms: video.channel.platforms, nicheKey: video.channel.nicheKey },
      }}
      posts={posts.map((p) => ({
        id: p.id,
        platform: p.platform,
        status: p.status,
        scheduledAt: p.scheduledAt.toISOString(),
        caption: p.caption,
        externalUrl: p.externalUrl,
        error: p.error,
      }))}
    />
  );
}
