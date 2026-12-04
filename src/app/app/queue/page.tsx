import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { QueueList } from "@/components/queue-list";
import { Tabs } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function QueuePage() {
  const user = await requireUser();
  const posts = await prisma.post.findMany({
    where: { userId: user.id, status: { in: ["needs_approval", "approved", "failed"] } },
    orderBy: { scheduledAt: "asc" },
    take: 100,
    include: { video: { select: { id: true, title: true, thumbPath: true } }, channel: { select: { name: true } } },
  });

  return (
    <div className="mx-auto max-w-4xl px-5 py-8">
      <div className="mb-6">
        <h1 className="text-[26px] font-semibold tracking-tight">Approval queue</h1>
        <p className="mt-1 text-[13px] text-white/40">Nothing posts without a yes here. Edit the caption inline, reschedule, or skip.</p>
      </div>
      <QueueList
        initial={posts.map((p) => ({
          id: p.id,
          platform: p.platform,
          status: p.status,
          scheduledAt: p.scheduledAt.toISOString(),
          caption: p.caption,
          externalUrl: p.externalUrl,
          error: p.error,
          video: p.video ? { id: p.video.id, title: p.video.title, thumbPath: p.video.thumbPath } : null,
          channel: { name: p.channel.name },
        }))}
      />
    </div>
  );
}
