import Link from "next/link";
import { Film, Filter } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card } from "@/components/ui";
import { VideoCard } from "@/components/video-card";
import { GenerateButton } from "@/components/generate-button";

export const dynamic = "force-dynamic";

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ channel?: string; status?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const [channels, videos] = await Promise.all([
    prisma.channel.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
    prisma.video.findMany({
      where: {
        userId: user.id,
        ...(sp.channel ? { channelId: sp.channel } : {}),
        ...(sp.status ? { status: sp.status } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: { channel: { select: { name: true } } },
    }),
  ]);

  const lite = channels.map((c) => ({ id: c.id, name: c.name, nicheKey: c.nicheKey, nichePrompt: c.nichePrompt, targetSeconds: c.targetSeconds }));

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Library</h1>
          <p className="mt-1 text-[13px] text-white/40">{videos.length} video{videos.length === 1 ? "" : "s"} · every file is a rendered MP4</p>
        </div>
        <GenerateButton channels={lite} />
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="flex items-center gap-1 text-white/30"><Filter size={12} /> Filter</span>
        <Link href="/app/videos" className={`rounded-full border px-2.5 py-1 ${!sp.channel && !sp.status ? "border-[#c8f751]/40 bg-[#c8f751]/10 text-[#d8ff72]" : "border-white/10 text-white/45 hover:border-white/25"}`}>
          All
        </Link>
        {["ready", "rendering", "failed"].map((s) => (
          <Link
            key={s}
            href={`/app/videos?status=${s}${sp.channel ? `&channel=${sp.channel}` : ""}`}
            className={`rounded-full border px-2.5 py-1 ${sp.status === s ? "border-[#c8f751]/40 bg-[#c8f751]/10 text-[#d8ff72]" : "border-white/10 text-white/45 hover:border-white/25"}`}
          >
            {s}
          </Link>
        ))}
        <span className="mx-1 h-3 w-px bg-white/10" />
        {channels.map((c) => (
          <Link
            key={c.id}
            href={`/app/videos?channel=${c.id}${sp.status ? `&status=${sp.status}` : ""}`}
            className={`rounded-full border px-2.5 py-1 ${sp.channel === c.id ? "border-[#c8f751]/40 bg-[#c8f751]/10 text-[#d8ff72]" : "border-white/10 text-white/45 hover:border-white/25"}`}
          >
            {c.name}
          </Link>
        ))}
      </div>

      {videos.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
          {videos.map((v) => (
            <VideoCard key={v.id} video={v} />
          ))}
        </div>
      ) : (
        <Card className="flex flex-col items-center justify-center p-16 text-center">
          <Film size={24} className="mb-3 text-white/20" />
          <p className="text-[14px] font-medium">Nothing here yet</p>
          <p className="mt-1 max-w-xs text-[12.5px] text-white/35">
            {sp.channel || sp.status ? "Try clearing the filters, or generate a new video." : "Generate your first video to fill the library."}
          </p>
        </Card>
      )}
    </div>
  );
}
