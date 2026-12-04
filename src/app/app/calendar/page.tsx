import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card } from "@/components/ui";
import { PLATFORMS } from "@/lib/presets";
import { LocalTime } from "@/components/local-time";

export const dynamic = "force-dynamic";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const now = new Date();
  const [y, m] = (sp.month || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`).split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 1));

  const posts = await prisma.post.findMany({
    where: { userId: user.id, scheduledAt: { gte: start, lt: end } },
    orderBy: { scheduledAt: "asc" },
    include: { video: { select: { id: true, title: true } } },
  });

  const firstWeekday = start.getUTCDay();
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (number | null)[] = [...Array(firstWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);

  const byDay = new Map<number, typeof posts>();
  for (const p of posts) {
    const d = new Date(p.scheduledAt).getUTCDate();
    byDay.set(d, [...(byDay.get(d) || []), p]);
  }

  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  const todayUtc = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Calendar</h1>
          <p className="mt-1 text-[13px] text-white/40">{posts.length} posts scheduled in {MONTHS[m - 1]} {y}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/app/calendar?month=${prev}`} className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-white/50 hover:bg-white/5">
            <ChevronLeft size={15} />
          </Link>
          <Link href="/app/calendar" className="rounded-lg border border-white/10 px-3 py-1.5 text-[12px] text-white/60 hover:bg-white/5">
            Today
          </Link>
          <Link href={`/app/calendar?month=${next}`} className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-white/50 hover:bg-white/5">
            <ChevronRight size={15} />
          </Link>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="grid grid-cols-7 border-b border-[#20242e] bg-white/[0.02]">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className="px-2 py-2 text-center text-[10.5px] uppercase tracking-wider text-white/30">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((day, i) => {
            const list = day ? byDay.get(day) || [] : [];
            const isToday = day && `${y}-${String(m).padStart(2, "0")}` === todayUtc && day === now.getUTCDate();
            return (
              <div key={i} className={`min-h-[104px] border-b border-r border-[#1a1e26] p-1.5 ${day ? "" : "bg-black/20"}`}>
                {day && (
                  <>
                    <div className={`mb-1 flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${isToday ? "bg-[#c8f751] font-semibold text-[#07080b]" : "text-white/35"}`}>
                      {day}
                    </div>
                    <div className="space-y-0.5">
                      {list.slice(0, 3).map((p) => {
                        const platform = PLATFORMS.find((x) => x.key === p.platform);
                        return (
                          <Link
                            key={p.id}
                            href={p.video ? `/app/videos/${p.video.id}` : "/app/queue"}
                            className="flex items-center gap-1 truncate rounded px-1 py-0.5 text-[10px] hover:bg-white/5"
                            title={`${platform?.name}: ${p.video?.title}`}
                          >
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: platform?.color }} />
                            <span className={`truncate ${p.status === "posted" ? "text-white/30 line-through" : "text-white/60"}`}>
                              <LocalTime iso={new Date(p.scheduledAt).toISOString()} mode="time" />{" "}
                              {p.video?.title.slice(0, 18)}
                            </span>
                          </Link>
                        );
                      })}
                      {list.length > 3 && <div className="pl-1 text-[9.5px] text-white/25">+{list.length - 3} more</div>}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <div className="mt-4 flex flex-wrap gap-3 text-[11px] text-white/35">
        {PLATFORMS.slice(0, 7).map((p) => (
          <span key={p.key} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: p.color }} /> {p.name}
          </span>
        ))}
      </div>
    </div>
  );
}
