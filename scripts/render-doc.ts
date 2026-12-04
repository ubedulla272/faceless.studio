/**
 * Renders the long-form map documentary end to end through the real pipeline:
 * chaptered Hindi voiceover -> timed storyboard -> map render -> captions ->
 * music -> 1080x1920 MP4, and writes it to the demo tenant's library.
 *
 *   npx tsx scripts/render-doc.ts [topic] [seconds]
 *
 * This is what the Studio does when you generate on a map channel whose target
 * length is 2 minutes or more; the script exists so the same path can be run
 * (and smoke-tested) from a terminal.
 */
import path from "node:path";
import { prisma } from "../src/lib/db";
import { absFromUrl } from "../src/lib/config";
import { createJobAndWait } from "./doc-job";

async function main() {
  const topic = process.argv[2] || "भारत का नक्शा";
  const seconds = Number(process.argv[3] || 300);

  const user = await prisma.user.findFirstOrThrow({ where: { email: "demo@faceless.studio" } });
  let channel = await prisma.channel.findFirst({ where: { userId: user.id, nicheKey: "maps", language: "hi-IN" } });
  if (!channel) {
    channel = await prisma.channel.create({
      data: {
        userId: user.id,
        name: "Atlas हिंदी",
        nicheKey: "maps",
        nichePrompt: "भारत का भूगोल, नक्शे की कहानियाँ",
        language: "hi-IN",
        stylePreset: "tech",
        captionStyle: "bold-yellow",
        voiceId: "hi-IN-SwaraNeural",
        targetSeconds: seconds,
        musicTrack: "ambient-focus",
      },
    });
  } else if (channel.targetSeconds !== seconds) {
    channel = await prisma.channel.update({ where: { id: channel.id }, data: { targetSeconds: seconds } });
  }

  console.log(`[doc] channel ${channel.name} · ${channel.language} · ${channel.targetSeconds}s`);
  const { videoId, mp4Path, durationSec } = await createJobAndWait({
    userId: user.id,
    channelId: channel.id,
    topic,
    onStage: (stage, pct, message) => console.log(`  ${pct}% [${stage}] ${message}`),
  });

  console.log(`[doc] video ${videoId}`);
  console.log(`[doc] ${path.resolve(absFromUrl(mp4Path))} · ${durationSec.toFixed(1)}s`);
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
