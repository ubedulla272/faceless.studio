import { requireAuth, handleError, json } from "@/lib/api";
import { createRerenderJob } from "@/lib/pipeline";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;
    const options = await req.json().catch(() => ({}));
    const { jobId } = await createRerenderJob({ userId: user.id, videoId: id, options });
    return json({ jobId }, 202);
  } catch (e) {
    return handleError(e);
  }
}
