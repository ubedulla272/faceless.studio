import { prisma } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;
    await prisma.video.deleteMany({ where: { id, userId: user.id } });
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;
    const video = await prisma.video.findFirst({ where: { id, userId: user.id }, include: { versions: true, channel: true } });
    if (!video) return json({ error: "Not found" }, 404);
    return json({ video });
  } catch (e) {
    return handleError(e);
  }
}
