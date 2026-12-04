import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ConnectionsGrid } from "@/components/connections-grid";
import { Card } from "@/components/ui";
import { providerStatus } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function ConnectionsPage() {
  const user = await requireUser();
  const conns = await prisma.platformConnection.findMany({ where: { userId: user.id } });
  const status = providerStatus();

  return (
    <div className="mx-auto max-w-5xl px-5 py-8">
      <div className="mb-6">
        <h1 className="text-[26px] font-semibold tracking-tight">Connections</h1>
        <p className="mt-1 text-[13px] text-white/40">
          Publish for real with your own free developer apps, or leave a platform in demo mode and the queue still runs end to end.
        </p>
      </div>

      <ConnectionsGrid
        initial={conns.map((c) => ({ platform: c.platform, mode: c.mode, status: c.status, handle: c.handle, lastError: c.lastError }))}
      />

      <Card className="mt-6 p-5">
        <h2 className="mb-2 text-[14px] font-medium">Why most platforms need a public file URL</h2>
        <p className="text-[12px] leading-relaxed text-white/40">
          YouTube, X, TikTok and Facebook accept a direct upload, so local files work. Instagram and Threads ask Meta to fetch the video from a
          URL, so they need a public HTTPS origin for your renders — set <code className="text-white/60">APP_URL</code> to a tunnel
          (Cloudflare Tunnel, ngrok) or run behind your own domain. The queue will keep those posts in <code className="text-white/60">failed</code> with
          the exact reason until that is set.
        </p>
        <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-white/30">
          <span>Script: {status.llm.label}</span>
          <span>· B-roll: {status.broll.provider}</span>
          <span>· Billing: {status.billing.provider}</span>
        </div>
      </Card>
    </div>
  );
}
