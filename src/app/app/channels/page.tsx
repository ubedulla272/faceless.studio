import Link from "next/link";
import { ArrowRight, Plus, Sparkles } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { NICHE_MAP, VOICES, CAPTION_MAP, STYLES } from "@/lib/presets";
import { Badge, Button, Card } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function ChannelsPage() {
  const user = await requireUser();
  const channels = await prisma.channel.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { videos: true, posts: true } } },
  });

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <div className="mb-7 flex items-end justify-between">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Channels</h1>
          <p className="mt-1 text-[13px] text-white/40">Each channel keeps its own niche, style, voice and posting rhythm.</p>
        </div>
        <Button href="/app/channels/new">
          <Plus size={15} /> New channel
        </Button>
      </div>

      {channels.length === 0 ? (
        <Card className="mesh flex flex-col items-center p-14 text-center">
          <Sparkles size={26} className="mb-3 text-[#c8f751]" />
          <h2 className="text-[17px] font-medium">No channels yet</h2>
          <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-white/40">
            A channel is a niche + a look + a voice. Create one and the generator can start producing daily shorts.
          </p>
          <Button href="/app/channels/new" className="mt-5">
            Create your first channel
          </Button>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {channels.map((c) => {
            const niche = NICHE_MAP[c.nicheKey];
            const style = STYLES[c.stylePreset as keyof typeof STYLES] || STYLES.cinematic;
            const voice = VOICES.find((v) => v.id === c.voiceId);
            return (
              <Link
                key={c.id}
                href={`/app/channels/${c.id}`}
                className="group overflow-hidden rounded-2xl border border-[#20242e] bg-[#0c0e13] transition hover:border-white/20"
              >
                <div className="flex">
                  <div className="w-24 shrink-0" style={{ background: style.swatch }} />
                  <div className="min-w-0 flex-1 p-4">
                    <div className="flex items-start justify-between">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[15px]">{niche?.emoji}</span>
                          <h3 className="truncate text-[14px] font-medium">{c.name}</h3>
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-white/35">
                          {niche?.name || "Custom"} · {voice?.name || c.voiceId} · {CAPTION_MAP[c.captionStyle]?.name}
                        </div>
                      </div>
                      <ArrowRight size={15} className="ml-2 shrink-0 text-white/20 group-hover:text-white/50" />
                    </div>
                    <p className="mt-2 line-clamp-2 text-[11.5px] leading-relaxed text-white/40">{c.nichePrompt}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Badge>{c._count.videos} videos</Badge>
                      <Badge>{c._count.posts} posts</Badge>
                      <Badge tone="neutral">{c.targetSeconds}s</Badge>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
