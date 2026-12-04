import { prisma } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;
    await prisma.apiKey.deleteMany({ where: { id, userId: user.id } });
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
