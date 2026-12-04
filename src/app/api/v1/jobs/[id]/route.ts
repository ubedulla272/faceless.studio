import { prisma } from "@/lib/db";
import { v1Auth, ok, fail } from "../../_shared";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await v1Auth(req);
  if (!user) return error!;
  const { id } = await params;
  const job = await prisma.job.findFirst({ where: { id, userId: user.id } });
  if (!job) return fail(404, "not_found", "Job not found");
  return ok({
    data: {
      id: job.id,
      status: job.status,
      stage: job.stage,
      progress: job.progress,
      message: job.message,
      videoId: job.videoId,
      result: JSON.parse(job.resultJson || "{}"),
      error: job.error,
    },
  });
}
