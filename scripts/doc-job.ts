/**
 * Runs one generation through the pipeline and waits for it to finish.
 * Shared by scripts/render-doc.ts and the test suite; the Studio itself uses
 * the queued job + worker path.
 */
import { prisma } from "../src/lib/db";
import { createGenerationJob } from "../src/lib/pipeline";

export async function createJobAndWait(opts: {
  userId: string;
  channelId: string;
  topic: string;
  onStage?: (stage: string, pct: number, message: string) => void;
  intervalMs?: number;
}): Promise<{ videoId: string; mp4Path: string; durationSec: number }> {
  const { jobId, videoId } = await createGenerationJob({
    userId: opts.userId,
    channelId: opts.channelId,
    topic: opts.topic,
  });
  let lastMessage = "";
  for (;;) {
    const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
    if (job.message && job.message !== lastMessage) {
      lastMessage = job.message;
      opts.onStage?.(job.stage, job.progress, job.message);
    }
    if (job.status === "done") {
      const video = await prisma.video.findUniqueOrThrow({ where: { id: videoId } });
      return { videoId, mp4Path: video.mp4Path || "", durationSec: video.durationSec || 0 };
    }
    if (job.status === "failed") throw new Error(job.message || "generation failed");
    await new Promise((r) => setTimeout(r, opts.intervalMs ?? 2000));
  }
}
