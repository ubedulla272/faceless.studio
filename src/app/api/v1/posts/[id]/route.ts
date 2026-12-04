import { prisma } from "@/lib/db";
import { v1Auth, ok, fail } from "../../_shared";
import { publishPost } from "@/lib/queue";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await v1Auth(req);
  if (!user) return error!;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { action?: string };
  const post = await prisma.post.findFirst({ where: { id, userId: user.id } });
  if (!post) return fail(404, "not_found", "Post not found");
  if (b.action === "approve") {
    await prisma.post.update({ where: { id }, data: { status: "approved" } });
    return ok({ data: { id, status: "approved" } });
  }
  if (b.action === "publish") {
    const result = await publishPost(id);
    return ok({ data: result }, result.ok ? 200 : 502);
  }
  return fail(400, "invalid_request", "action must be approve or publish");
}
