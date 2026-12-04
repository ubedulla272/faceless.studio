import { prisma } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";
import { newApiKey } from "@/lib/auth";

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const keys = await prisma.apiKey.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } });
    return json({ keys: keys.map((k) => ({ id: k.id, name: k.name, prefix: k.prefix, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt })) });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const { name } = (await req.json()) as { name?: string };
    const count = await prisma.apiKey.count({ where: { userId: user.id } });
    if (count >= 10) throw new Error("10 API keys is the maximum — revoke one first");
    const key = newApiKey();
    await prisma.apiKey.create({ data: { userId: user.id, name: (name || "Default key").slice(0, 40), prefix: key.prefix, keyHash: key.hash } });
    return json({ key: key.raw, prefix: key.prefix }, 201);
  } catch (e) {
    return handleError(e);
  }
}
