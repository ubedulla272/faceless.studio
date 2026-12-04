import { prisma } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;
    const job = await prisma.job.findFirst({ where: { id, userId: user.id } });
    if (!job) return json({ error: "Job not found" }, 404);
    return json({ job });
  } catch (e) {
    return handleError(e);
  }
}
