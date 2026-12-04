import { prisma } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;
    const body = await req.json();
    const allowed = ["name", "handle", "nichePrompt", "stylePreset", "voiceId", "language", "captionStyle", "musicTrack", "targetSeconds"];
    const data: Record<string, unknown> = {};
    for (const k of allowed) if (body[k] !== undefined) data[k] = body[k];
    if (Array.isArray(body.platforms)) data.platforms = body.platforms.join(",");
    const channel = await prisma.channel.updateMany({ where: { id, userId: user.id }, data });
    if (!channel.count) throw new Error("Channel not found");
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;
    await prisma.channel.deleteMany({ where: { id, userId: user.id } });
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
