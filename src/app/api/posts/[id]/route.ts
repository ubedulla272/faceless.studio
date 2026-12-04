import { prisma } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";
import { publishPost } from "@/lib/queue";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;
    const body = await req.json();
    const post = await prisma.post.findFirst({ where: { id, userId: user.id } });
    if (!post) return json({ error: "Post not found" }, 404);

    switch (body.action) {
      case "approve":
        await prisma.post.update({ where: { id }, data: { status: "approved" } });
        return json({ ok: true });
      case "skip":
        await prisma.post.update({ where: { id }, data: { status: "skipped" } });
        return json({ ok: true });
      case "retry":
        await prisma.post.update({ where: { id }, data: { status: "approved", error: null } });
        return json({ ok: true });
      case "publish": {
        await prisma.post.update({ where: { id }, data: { status: "approved" } });
        const result = await publishPost(id);
        return json({ ok: result.ok, result });
      }
      case "reschedule":
        if (!body.scheduledAt) throw new Error("scheduledAt required");
        await prisma.post.update({ where: { id }, data: { scheduledAt: new Date(body.scheduledAt) } });
        return json({ ok: true });
      case "caption":
        await prisma.post.update({ where: { id }, data: { caption: String(body.caption || "").slice(0, 2200) } });
        return json({ ok: true });
      case "approve-all":
        await prisma.post.updateMany({ where: { userId: user.id, status: "needs_approval" }, data: { status: "approved" } });
        return json({ ok: true });
      default:
        return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;
    await prisma.post.deleteMany({ where: { id, userId: user.id } });
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
