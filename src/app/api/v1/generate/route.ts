import { v1Auth, ok, fail } from "../_shared";
import { createGenerationJob } from "@/lib/pipeline";
import { prisma } from "@/lib/db";

export async function POST(req: Request) {
  const { user, error } = await v1Auth(req);
  if (!user) return error!;
  const b = (await req.json().catch(() => ({}))) as { channelId?: string; topic?: string };
  if (!b.channelId) return fail(400, "invalid_request", "channelId is required");
  const channel = await prisma.channel.findFirst({ where: { id: b.channelId, userId: user.id } });
  if (!channel) return fail(404, "not_found", "Channel not found");
  const { jobId, videoId } = await createGenerationJob({ userId: user.id, channelId: channel.id, topic: b.topic });
  return ok({ data: { jobId, videoId, status: "queued", poll: `/api/v1/jobs/${jobId}` } }, 202);
}
