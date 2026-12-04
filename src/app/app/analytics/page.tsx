import Link from "next/link";
import { prisma, parseJson } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card } from "@/components/ui";
import { PLATFORMS } from "@/lib/presets";

export const dynamic = "force-dynamic";

type Metrics = { views?: number; likes?: number; comments?: number; shares?: number };

export default async function AnalyticsPage() {
  const user = await requireUser();
  const [posts, channels, videosReady] = await Promise.all([
    prisma.post.findMany({
      where: { userId: user.id, status: "posted" },
      include: { channel: { select: { name: true } }, video: { select: { title: true, id: true } } },
      orderBy: { postedAt: "desc" },
      take: 300,
    }),
    prisma.channel.findMany({ where: { userId: user.id }, select: { id: true, name: true } }),
    prisma.video.count({ where: { userId: user.id, status: "ready" } }),
  ]);

  const totals = posts.reduce(
    (acc, p) => {
      const m = parseJson<Metrics>(p.metricsJson, {});
      acc.views += m.views || 0;
      acc.likes += m.likes || 0;
      acc.comments += m.comments || 0;
      acc.shares += m.shares || 0;
      return acc;
    },
    { views: 0, likes: 0, comments: 0, shares: 0 },
  );

  // last 14 days series
  const days: { label: string; views: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    d.setHours(0, 0, 0, 0);
    const next = new Date(d.getTime() + 86_400_000);
    const dayPosts = posts.filter((p) => p.postedAt && p.postedAt >= d && p.postedAt < next);
    const views = dayPosts.reduce((a, p) => a + (parseJson<Metrics>(p.metricsJson, {}).views || 0), 0);
    days.push({ label: d.toLocaleDateString("en-US", { month: "numeric", day: "numeric" }), views });
  }
  const max = Math.max(1, ...days.map((d) => d.views));

  const byPlatform = PLATFORMS.map((p) => {
    const list = posts.filter((x) => x.platform === p.key);
    const views = list.reduce((a, x) => a + (parseJson<Metrics>(x.metricsJson, {}).views || 0), 0);
    const likes = list.reduce((a, x) => a + (parseJson<Metrics>(x.metricsJson, {}).likes || 0), 0);
    return { ...p, count: list.length, views, likes };
  }).filter((p) => p.count > 0);

  const byChannel = channels.map((c) => {
    const list = posts.filter((p) => p.channel.name === c.name);
    const views = list.reduce((a, x) => a + (parseJson<Metrics>(x.metricsJson, {}).views || 0), 0);
    return { ...c, count: list.length, views };
  });

  const engagement = totals.views ? ((totals.likes + totals.comments + totals.shares) / totals.views) * 100 : 0;

  const stats = [
    ["Total views", totals.views.toLocaleString()],
    ["Likes", totals.likes.toLocaleString()],
    ["Engagement", `${engagement.toFixed(1)}%`],
    ["Published", String(posts.length)],
  ];

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Analytics</h1>
          <p className="mt-1 text-[13px] text-white/40">
            {videosReady} rendered videos · {posts.length} published posts
          </p>
        </div>
        <Badge tone="warn">Demo publisher metrics are simulated · connect a platform for real numbers</Badge>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([label, value]) => (
          <Card key={label} className="p-4">
            <div className="text-[11px] text-white/40">{label}</div>
            <div className="mt-1.5 text-[24px] font-semibold tabular-nums leading-none">{value}</div>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[14px] font-medium">Views · last 14 days</h2>
            <span className="text-[11px] text-white/30">daily</span>
          </div>
          <div className="flex h-[180px] items-end gap-1.5">
            {days.map((d) => (
              <div key={d.label} className="group relative flex flex-1 flex-col items-center justify-end">
                <div
                  className="w-full rounded-t bg-gradient-to-t from-[#8b7bff]/40 to-[#c8f751]/80 transition group-hover:from-[#8b7bff]/60"
                  style={{ height: `${Math.max(3, (d.views / max) * 150)}px` }}
                />
                <span className="mt-1.5 text-[8.5px] text-white/25">{d.label}</span>
                <span className="pointer-events-none absolute -top-6 rounded bg-black/80 px-1.5 py-0.5 text-[10px] text-white opacity-0 transition group-hover:opacity-100">
                  {d.views.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 text-[14px] font-medium">By platform</h2>
          {byPlatform.length ? (
            <div className="space-y-2.5">
              {byPlatform
                .sort((a, b) => b.views - a.views)
                .map((p) => (
                  <div key={p.key}>
                    <div className="mb-1 flex items-center justify-between text-[11.5px]">
                      <span className="flex items-center gap-1.5 text-white/70">
                        <span className="h-2 w-2 rounded-full" style={{ background: p.color }} /> {p.name}
                      </span>
                      <span className="text-white/40">{p.views.toLocaleString()} views · {p.count}</span>
                    </div>
                    <div className="h-1 overflow-hidden rounded-full bg-white/8">
                      <div className="h-full rounded-full" style={{ width: `${Math.max(4, (p.views / max) * 100)}%`, background: p.color }} />
                    </div>
                  </div>
                ))}
            </div>
          ) : (
            <p className="py-6 text-center text-[12px] text-white/30">Publish a post to see platform performance.</p>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 text-[14px] font-medium">Channels</h2>
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-[10.5px] uppercase tracking-wider text-white/30">
                <th className="pb-2 font-normal">Channel</th>
                <th className="pb-2 text-right font-normal">Posts</th>
                <th className="pb-2 text-right font-normal">Views</th>
              </tr>
            </thead>
            <tbody>
              {byChannel.map((c) => (
                <tr key={c.id} className="border-t border-white/5">
                  <td className="py-2 text-white/70">{c.name}</td>
                  <td className="py-2 text-right tabular-nums text-white/50">{c.count}</td>
                  <td className="py-2 text-right tabular-nums text-white/50">{c.views.toLocaleString()}</td>
                </tr>
              ))}
              {!byChannel.length && (
                <tr>
                  <td colSpan={3} className="py-6 text-center text-white/30">No channels yet</td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 text-[14px] font-medium">Recent posts</h2>
          <div className="space-y-2">
            {posts.slice(0, 6).map((p) => {
              const m = parseJson<Metrics>(p.metricsJson, {});
              return (
                <Link key={p.id} href={p.video ? `/app/videos/${p.video.id}` : "#"} className="flex items-center gap-2 text-[11.5px] hover:text-white">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: PLATFORMS.find((x) => x.key === p.platform)?.color }} />
                  <span className="min-w-0 flex-1 truncate text-white/60">{p.video?.title}</span>
                  <span className="tabular-nums text-white/35">{(m.views || 0).toLocaleString()}</span>
                  <span className="text-white/20">{p.externalUrl ? "↗" : ""}</span>
                </Link>
              );
            })}
            {!posts.length && <p className="py-6 text-center text-[12px] text-white/30">No published posts yet.</p>}
          </div>
        </Card>
      </div>
    </div>
  );
}
