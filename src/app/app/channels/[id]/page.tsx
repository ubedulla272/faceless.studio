import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Film } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Card } from "@/components/ui";
import { ChannelAdmin } from "@/components/channel-admin";
import { GenerateButton } from "@/components/generate-button";
import { VideoCard } from "@/components/video-card";

export const dynamic = "force-dynamic";

export default async function ChannelPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const channel = await prisma.channel.findFirst({ where: { id, userId: user.id } });
  if (!channel) notFound();
  const [videos, schedules] = await Promise.all([
    prisma.video.findMany({
      where: { channelId: channel.id },
      orderBy: { createdAt: "desc" },
      take: 24,
      include: { channel: { select: { name: true } } },
    }),
    prisma.schedule.findMany({ where: { channelId: channel.id } }),
  ]);

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <Link href="/app/channels" className="mb-5 inline-flex items-center gap-1 text-[12.5px] text-white/40 hover:text-white">
        <ChevronLeft size={14} /> Channels
      </Link>

      <ChannelAdmin
        channel={{
          id: channel.id,
          name: channel.name,
          handle: channel.handle,
          nichePrompt: channel.nichePrompt,
          stylePreset: channel.stylePreset,
          voiceId: channel.voiceId,
          language: channel.language,
          captionStyle: channel.captionStyle,
          musicTrack: channel.musicTrack,
          targetSeconds: channel.targetSeconds,
          platforms: channel.platforms,
        }}
        schedules={schedules.map((s) => ({
          id: s.id,
          daysOfWeek: s.daysOfWeek,
          timesUtc: s.timesUtc,
          timezone: s.timezone,
          platforms: s.platforms,
          requireApproval: s.requireApproval,
          active: s.active,
        }))}
      />

      <div className="mt-8 mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-medium">Videos</h2>
        <GenerateButton
          channels={[{ id: channel.id, name: channel.name, nicheKey: channel.nicheKey, nichePrompt: channel.nichePrompt, targetSeconds: channel.targetSeconds }]}
          defaultChannelId={channel.id}
          size="sm"
        />
      </div>
      {videos.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {videos.map((v) => (
            <VideoCard key={v.id} video={v} />
          ))}
        </div>
      ) : (
        <Card className="flex flex-col items-center justify-center p-12 text-center">
          <Film size={22} className="mb-2 text-white/20" />
          <p className="text-[13px] text-white/50">No videos on this channel yet.</p>
        </Card>
      )}
    </div>
  );
}
