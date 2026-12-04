import { prisma } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";
import { ADAPTERS } from "@/lib/publishers";
import { platformConfig } from "@/lib/config";

export async function POST(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  try {
    const user = await requireAuth(req);
    const { platform } = await params;
    if (!ADAPTERS.includes(platform)) throw new Error("Unknown platform");
    const body = (await req.json()) as { mode?: string; handle?: string; credentials?: Record<string, string> };
    const mode = body.mode === "credentials" || body.mode === "oauth" ? "credentials" : "demo";

    if (mode === "credentials" && !platformConfig(platform)?.configured) {
      const cfg = platformConfig(platform);
      throw new Error(
        `${platform} app credentials are missing. Add ${cfg?.idVar} and ${cfg?.secretVar} to .env, restart, then connect again.`,
      );
    }

    const credentials = body.credentials || {};
    if (mode === "credentials" && !credentials.access_token && !credentials.accessToken) {
      throw new Error("An access token is required for a live connection — run the OAuth flow or paste the token");
    }

    const connection = await prisma.platformConnection.upsert({
      where: { userId_platform: { userId: user.id, platform } },
      create: {
        userId: user.id,
        platform,
        handle: body.handle || "",
        mode,
        status: mode === "demo" ? "demo" : "connected",
        credentialsJson: JSON.stringify(credentials),
      },
      update: {
        handle: body.handle || "",
        mode,
        status: mode === "demo" ? "demo" : "connected",
        credentialsJson: JSON.stringify(credentials),
        lastError: null,
      },
    });
    return json({ connection });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  try {
    const user = await requireAuth(req);
    const { platform } = await params;
    await prisma.platformConnection.deleteMany({ where: { userId: user.id, platform } });
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
