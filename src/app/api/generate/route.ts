import { z } from "zod";
import { requireAuth, handleError, json } from "@/lib/api";
import { createGenerationJob } from "@/lib/pipeline";

const schema = z.object({ channelId: z.string(), topic: z.string().max(180).optional() });

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = schema.parse(await req.json());
    const { jobId, videoId } = await createGenerationJob({ userId: user.id, channelId: body.channelId, topic: body.topic });
    return json({ jobId, videoId }, 202);
  } catch (e) {
    return handleError(e);
  }
}
