import { z } from "zod";
import { requireAuth, handleError, json } from "@/lib/api";
import { createSlideshowJob } from "@/lib/pipeline";

const schema = z.object({
  channelId: z.string(),
  title: z.string().min(1).max(80),
  slides: z.array(z.object({ text: z.string().min(1).max(140), subtext: z.string().max(140).optional(), query: z.string().default("abstract") })).min(2).max(10),
  narrate: z.boolean().default(false),
  musicTrack: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await createSlideshowJob({ userId: user.id, ...body });
    return json(res, 202);
  } catch (e) {
    return handleError(e);
  }
}
