import { prisma } from "@/lib/db";
import { v1Auth, ok, fail } from "../../_shared";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await v1Auth(req);
  if (!user) return error!;
  const { id } = await params;
  const video = await prisma.video.findFirst({ where: { id, userId: user.id }, include: { versions: true } });
  if (!video) return fail(404, "not_found", "Video not found");
  return ok({ data: video });
}
