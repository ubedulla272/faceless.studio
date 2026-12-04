import Link from "next/link";
import { Film, Plus, Sparkles } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Button, Card } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function SlideshowsPage() {
  const user = await requireUser();
  const slideshows = await prisma.slideshow.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: { channel: { select: { name: true } } },
  });

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Slideshows</h1>
          <p className="mt-1 text-[13px] text-white/40">Carousel-style videos built from images and prompts.</p>
        </div>
        <Button href="/app/slideshows/new">
          <Plus size={15} /> New slideshow
        </Button>
      </div>

      {slideshows.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {slideshows.map((s) => (
            <Card key={s.id} className="overflow-hidden">
              <div className="relative aspect-[9/13] bg-[#0a0c10]">
                {s.videoPath ? (
                  <video src={s.videoPath} controls playsInline className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-white/20">
                    <Film size={24} />
                  </div>
                )}
              </div>
              <div className="p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate text-[13px] font-medium">{s.title}</h3>
                  <Badge tone={s.status === "ready" ? "good" : s.status === "failed" ? "bad" : "info"}>{s.status}</Badge>
                </div>
                <div className="mt-0.5 text-[11px] text-white/30">{s.channel.name} · {JSON.parse(s.slidesJson).length} slides</div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="flex flex-col items-center p-14 text-center">
          <Sparkles size={24} className="mb-3 text-[#c8f751]" />
          <p className="text-[14px] font-medium">No slideshows yet</p>
          <p className="mt-1 max-w-sm text-[12.5px] text-white/40">Write a few slides and the studio renders them with motion, music and a progress bar.</p>
          <Button href="/app/slideshows/new" className="mt-4" size="sm">Build one</Button>
        </Card>
      )}
    </div>
  );
}
