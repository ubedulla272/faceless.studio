import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckSquare,
  CircleDollarSign,
  Film,
  Layers,
  Plus,
  Radio,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { prisma, parseJson } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { providerStatus } from "@/lib/config";
import { Badge, Button, Card } from "@/components/ui";
import { GenerateButton } from "@/components/generate-button";
import { VideoCard } from "@/components/video-card";
import { LocalTime } from "@/components/local-time";
import { NICHE_MAP } from "@/lib/presets";

export const dynamic = "force-dynamic";

function greeting() {
  const h = new Date().getUTCHours();
  if (h < 11) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export default async function DashboardPage() {
  const user = await requireUser();
  const [channels, videos, posts, pending, published, postedRows] = await Promise.all([
    prisma.channel.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
    prisma.video.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { channel: { select: { name: true } } },
    }),
    prisma.post.findMany({
      where: { userId: user.id, status: { in: ["needs_approval", "approved"] } },
      orderBy: { scheduledAt: "asc" },
      take: 5,
      include: { video: { select: { title: true, thumbPath: true } }, channel: { select: { name: true } } },
    }),
    prisma.post.count({ where: { userId: user.id, status: "needs_approval" } }),
    prisma.post.count({ where: { userId: user.id, status: "posted" } }),
    prisma.post.findMany({ where: { userId: user.id, status: "posted" }, select: { metricsJson: true } }),
  ]);
  const viewsTotal = postedRows.reduce((a, r) => a + ((JSON.parse(r.metricsJson || "{}").views as number) || 0), 0);

  const status = providerStatus();
  const channelLite = channels.map((c) => ({
    id: c.id,
    name: c.name,
    nicheKey: c.nicheKey,
    nichePrompt: c.nichePrompt,
    targetSeconds: c.targetSeconds,
  }));

  const stats = [
    { label: "Videos rendered", value: await prisma.video.count({ where: { userId: user.id, status: "ready" } }), icon: Film, note: "1080×1920 MP4" },
    { label: "Posts published", value: published, icon: Radio, note: `${pending} waiting for approval` },
    { label: "Views tracked", value: viewsTotal.toLocaleString(), icon: BarChart3, note: "demo metrics until platforms connect" },
    { label: "Credits left", value: user.credits, icon: CircleDollarSign, note: `${user.plan} plan` },
  ];

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">
            {greeting()}, {user.name.split(" ")[0]}
          </h1>
          <p className="mt-1 text-[13px] text-white/40">
            {channels.length
              ? `${channels.length} channel${channels.length > 1 ? "s" : ""} · ${pending} awaiting approval · ${status.llm.live ? "LLM connected" : "local writer active"}`
              : "Start by creating a channel — it takes about a minute."}
          </p>
        </div>
        <div className="flex gap-2">
          <Button href="/app/slideshows/new" variant="outline" size="md">
            <Layers size={15} /> Slideshow
          </Button>
          <GenerateButton channels={channelLite} />
        </div>
      </div>

      {!channels.length && (
        <Card className="mb-8 overflow-hidden">
          <div className="mesh p-8">
            <div className="max-w-lg">
              <Badge tone="lime">Step 1 of 3</Badge>
              <h2 className="mt-3 text-[22px] font-semibold tracking-tight">Set up your first faceless channel</h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-white/50">
                Pick a niche, a visual style, a voice and a caption look. Every video you generate after that inherits them, and the queue
                fills itself.
              </p>
              <div className="mt-5 flex gap-2">
                <Button href="/app/channels/new">
                  <Plus size={15} /> Create channel
                </Button>
                <Button href="/app/channels" variant="ghost">
                  Browse 28 niches
                </Button>
              </div>
            </div>
          </div>
        </Card>
      )}

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="p-4">
            <div className="flex items-center justify-between text-[11px] text-white/40">
              <span>{s.label}</span>
              <s.icon size={14} className="text-white/25" />
            </div>
            <div className="mt-2 text-[26px] font-semibold leading-none tracking-tight tabular-nums">{s.value}</div>
            <div className="mt-1.5 text-[11px] text-white/30">{s.note}</div>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.55fr_1fr]">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[15px] font-medium">Recent renders</h2>
            <Link href="/app/videos" className="flex items-center gap-1 text-[12px] text-white/40 hover:text-white">
              Library <ArrowRight size={12} />
            </Link>
          </div>
          {videos.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {videos.slice(0, 8).map((v) => (
                <VideoCard key={v.id} video={v} />
              ))}
            </div>
          ) : (
            <Card className="flex flex-col items-center justify-center p-10 text-center">
              <Sparkles size={22} className="mb-3 text-[#c8f751]" />
              <p className="text-[14px] font-medium">No renders yet</p>
              <p className="mt-1 max-w-xs text-[12.5px] leading-relaxed text-white/40">
                Generate your first video — the script is researched live and the MP4 is rendered locally with FFmpeg.
              </p>
              <div className="mt-4">
                <GenerateButton channels={channelLite} label="Generate my first video" size="sm" />
              </div>
            </Card>
          )}

          <div className="mt-8">
            <h2 className="mb-3 text-[15px] font-medium">Channels</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {channels.map((c) => {
                const niche = NICHE_MAP[c.nicheKey];
                return (
                  <Link
                    key={c.id}
                    href={`/app/channels/${c.id}`}
                    className="flex items-center gap-3 rounded-xl border border-[#20242e] bg-[#0c0e13] p-3 transition hover:border-white/20"
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/5 text-[16px]">{niche?.emoji || "🎬"}</span>
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium">{c.name}</div>
                      <div className="truncate text-[11px] text-white/35">{niche?.name || "Custom"} · {c.voiceId.replace("Neural", "")}</div>
                    </div>
                    <ArrowRight size={14} className="ml-auto text-white/20" />
                  </Link>
                );
              })}
              {channels.length > 0 && (
                <Link
                  href="/app/channels/new"
                  className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 p-3 text-[12.5px] text-white/35 hover:border-white/25 hover:text-white/60"
                >
                  <Plus size={14} /> Add channel
                </Link>
              )}
            </div>
          </div>
        </section>

        <aside className="space-y-4">
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[13.5px] font-medium">Queue</h2>
              <Link href="/app/queue" className="text-[11.5px] text-white/40 hover:text-white">
                Open
              </Link>
            </div>
            {posts.length ? (
              <div className="space-y-2.5">
                {posts.map((p) => (
                  <div key={p.id} className="flex items-center gap-2.5">
                    <div className="h-10 w-6 shrink-0 overflow-hidden rounded bg-white/5">
                      {p.video?.thumbPath && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.video.thumbPath} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] text-white/80">{p.video?.title || "Untitled"}</div>
                      <div className="text-[10.5px] text-white/35">
                        <LocalTime iso={new Date(p.scheduledAt).toISOString()} mode="short" /> · {p.platform}
                      </div>
                    </div>
                    <Badge tone={p.status === "approved" ? "good" : "warn"}>{p.status === "approved" ? "ready" : "review"}</Badge>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-4 text-center text-[12px] text-white/30">Nothing scheduled yet.</p>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="mb-3 text-[13.5px] font-medium">Pipeline status</h2>
            <div className="space-y-2 text-[11.5px]">
              {[
                ["Script", status.llm.label, status.llm.live],
                ["Voice", "Edge neural TTS", true],
                ["B-roll", status.broll.provider === "bundled" ? "Bundled CC0 pack" : status.broll.provider, true],
                ["Render", "FFmpeg · 1080×1920", true],
                ["Billing", status.billing.live ? "Stripe test mode" : "Mock payments", true],
              ].map(([k, v, ok]) => (
                <div key={k as string} className="flex items-center justify-between gap-2">
                  <span className="text-white/35">{k}</span>
                  <span className="flex min-w-0 items-center gap-1.5 text-right text-white/60">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ok ? "bg-emerald-400" : "bg-amber-400"}`} />
                    <span className="truncate">{v}</span>
                  </span>
                </div>
              ))}
            </div>
            <Link href="/app/settings" className="mt-3 block text-[11.5px] text-[#c8f751] hover:underline">
              Add free API keys →
            </Link>
          </Card>

          <Card className="p-4">
            <h2 className="mb-2 flex items-center gap-1.5 text-[13.5px] font-medium">
              <TrendingUp size={14} className="text-[#c8f751]" /> This week
            </h2>
            <div className="grid grid-cols-2 gap-3 pt-1">
              {[
                ["Renders", videos.length],
                ["Pending", pending],
                ["Published", published],
                ["Views", viewsTotal.toLocaleString()],
              ].map(([k, v]) => (
                <div key={k as string}>
                  <div className="text-[19px] font-semibold tabular-nums">{v}</div>
                  <div className="text-[10.5px] text-white/30">{k}</div>
                </div>
              ))}
            </div>
            <Link href="/app/analytics" className="mt-3 flex items-center gap-1 text-[11.5px] text-white/40 hover:text-white">
              Analytics <ArrowRight size={11} />
            </Link>
          </Card>

          {pending > 0 && (
            <Link href="/app/queue" className="flex items-center gap-2 rounded-xl border border-[#c8f751]/25 bg-[#c8f751]/[0.06] px-3.5 py-3 text-[12.5px] text-[#d8ff72] hover:bg-[#c8f751]/10">
              <CheckSquare size={15} /> {pending} post{pending > 1 ? "s" : ""} need your approval
            </Link>
          )}
        </aside>
      </div>
    </div>
  );
}
