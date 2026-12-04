import { prisma } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";
import { providerStatus } from "@/lib/config";

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const connections = await prisma.platformConnection.findMany({ where: { userId: user.id } });
    return json({ connections, status: providerStatus() });
  } catch (e) {
    return handleError(e);
  }
}
