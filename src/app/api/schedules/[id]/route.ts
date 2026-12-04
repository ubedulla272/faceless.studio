import { prisma } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;
    const b = await req.json();
    const data: Record<string, unknown> = {};
    if (Array.isArray(b.daysOfWeek)) data.daysOfWeek = b.daysOfWeek.join(",");
    if (Array.isArray(b.times)) data.timesUtc = b.times.join(",");
    if (Array.isArray(b.platforms)) data.platforms = b.platforms.join(",");
    for (const k of ["name", "timezone", "active", "requireApproval", "autoGenerate"]) if (b[k] !== undefined) data[k] = b[k];
    await prisma.schedule.updateMany({ where: { id, userId: user.id }, data });
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;
    await prisma.schedule.deleteMany({ where: { id, userId: user.id } });
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
