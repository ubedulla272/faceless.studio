/**
 * Seed: creates a demo account with channels, real rendered videos, a queue,
 * published posts with analytics, schedules, connections and billing history.
 *
 *   npm run seed
 *
 * Renders are real FFmpeg jobs, so this takes a couple of minutes.
 */
import { prisma } from "../src/lib/db";
import { hashPassword } from "../src/lib/auth";
import { createGenerationJob, createSlideshowJob } from "../src/lib/pipeline";
import { demoMetrics } from "../src/lib/publishers";
import { refreshMetrics } from "../src/lib/queue";

const DEMO = { email: "demo@faceless.studio", password: "demo12345", name: "Alex Rivera" };

async function waitForJob(jobId: string, label: string, timeoutMs = 300_000) {
  const started = Date.now();
  process.stdout.write(`  ${label} `);
  while (Date.now() - started < timeoutMs) {
    const job = await prisma.job.findUnique({ where: { id: jobId } });
    if (!job) throw new Error("job disappeared");
    if (job.status === "done") {
      console.log(`✓ ${job.message}`);
      return job;
    }
    if (job.status === "failed") {
      console.log(`✗ ${job.error}`);
      throw new Error(`${label} failed: ${job.error}`);
    }
    process.stdout.write(".");
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`${label} timed out`);
}

async function main() {
  console.log("→ resetting demo account");
  const existing = await prisma.user.findUnique({ where: { email: DEMO.email } });
  if (existing) await prisma.user.delete({ where: { id: existing.id } });

  const user = await prisma.user.create({
    data: {
      email: DEMO.email,
      name: DEMO.name,
      passwordHash: await hashPassword(DEMO.password),
      plan: "creator",
      credits: 520,
      creditLedger: { create: [{ delta: 600, reason: "Creator plan — monthly credits", balanceAfter: 600 }] },
      invoices: {
        create: { plan: "creator", interval: "monthly", amountCents: 2900, credits: 600, status: "paid", provider: "mock", externalId: "mock_seed" },
      },
    },
  });

  console.log("→ creating channels");
  const money = await prisma.channel.create({
    data: {
      userId: user.id,
      name: "Money in 45",
      handle: "@moneyin45",
      nicheKey: "finance",
      nichePrompt: "Explain one counter-intuitive money habit in under 45 seconds. Concrete numbers, no hype.",
      stylePreset: "luxury",
      voiceId: "en-US-AriaNeural",
      language: "en-US",
      captionStyle: "bold-yellow",
      musicTrack: "uplift",
      targetSeconds: 35,
      platforms: "youtube,instagram,tiktok",
    },
  });
  const stoic = await prisma.channel.create({
    data: {
      userId: user.id,
      name: "Stoic Minutes",
      handle: "@stoicminutes",
      nicheKey: "stoicism",
      nichePrompt: "Take one Stoic practice and apply it to a concrete modern annoyance. Calm, no clichés.",
      stylePreset: "cinematic",
      voiceId: "en-GB-RyanNeural",
      language: "en-GB",
      captionStyle: "clean-white",
      musicTrack: "ambient-focus",
      targetSeconds: 40,
      platforms: "youtube,x,threads",
    },
  });
  const mind = await prisma.channel.create({
    data: {
      userId: user.id,
      name: "Mind Traps",
      handle: "@mindtraps",
      nicheKey: "psychology",
      nichePrompt: "Name a cognitive bias, show it in a daily situation, then give the counter-move.",
      stylePreset: "soft",
      voiceId: "en-US-EmmaNeural",
      language: "en-US",
      captionStyle: "neon-pop",
      musicTrack: "lofi-drift",
      targetSeconds: 30,
      platforms: "instagram,tiktok,youtube",
    },
  });

  // Long-form map channel: 5-minute Hindi documentaries. The seed creates the
  // channel; `npm run doc` renders the India film (map frames are slow, so it
  // is a separate command rather than part of the seed run).
  const atlasHi = await prisma.channel.create({
    data: {
      userId: user.id,
      name: "Atlas हिंदी",
      handle: "@atlashindi",
      nicheKey: "maps",
      nichePrompt: "भारत का भूगोल और नक्शे की कहानियाँ, पाँच मिनट के एपिसोड में।",
      stylePreset: "tech",
      voiceId: "hi-IN-SwaraNeural",
      language: "hi-IN",
      captionStyle: "bold-yellow",
      musicTrack: "ambient-focus",
      targetSeconds: 300,
      platforms: "youtube",
    },
  });

  console.log("→ creating schedules");
  await prisma.schedule.createMany({
    data: [
      { userId: user.id, channelId: money.id, daysOfWeek: "1,2,3,4,5", timesUtc: "13:00,21:00", timezone: "America/New_York", platforms: "youtube,instagram,tiktok" },
      { userId: user.id, channelId: stoic.id, daysOfWeek: "2,4,6", timesUtc: "15:30", timezone: "Europe/London", platforms: "youtube,x,threads" },
      { userId: user.id, channelId: mind.id, daysOfWeek: "1,3,5,0", timesUtc: "17:00", timezone: "America/Los_Angeles", platforms: "instagram,tiktok,youtube" },
      { userId: user.id, channelId: atlasHi.id, daysOfWeek: "6", timesUtc: "12:00", timezone: "Asia/Kolkata", platforms: "youtube" },
    ],
  });

  console.log("→ connecting platforms (demo mode)");
  await prisma.platformConnection.createMany({
    data: [
      { userId: user.id, platform: "youtube", mode: "demo", status: "demo", handle: "@moneyin45" },
      { userId: user.id, platform: "instagram", mode: "demo", status: "demo", handle: "@mindtraps" },
      { userId: user.id, platform: "tiktok", mode: "demo", status: "demo", handle: "@moneyin45" },
      { userId: user.id, platform: "x", mode: "demo", status: "demo", handle: "@stoicminutes" },
    ],
  });

  console.log("→ rendering videos (real FFmpeg jobs)");
  const specs = [
    { channel: money, topic: "Why compounding feels slow before it feels fast", backdateDays: 9 },
    { channel: money, topic: "Pay yourself first, before the bills", backdateDays: 2 },
    { channel: stoic, topic: "Focus on what you can control, ignore the rest", backdateDays: 5 },
    { channel: mind, topic: "The spotlight effect makes you overestimate attention", backdateDays: 1 },
  ];

  const videos: { id: string; title: string; scriptJson: string; channelId: string }[] = [];
  for (const s of specs) {
    const { jobId, videoId } = await createGenerationJob({ userId: user.id, channelId: s.channel.id, topic: s.topic });
    await waitForJob(jobId, `"${s.topic.slice(0, 34)}…"`);
    const created = await prisma.video.findUnique({ where: { id: videoId } });
    const date = new Date(Date.now() - s.backdateDays * 86_400_000);
    await prisma.video.update({ where: { id: videoId }, data: { createdAt: date, updatedAt: date } });
    videos.push({ id: created!.id, title: created!.title, scriptJson: created!.scriptJson, channelId: s.channel.id });
  }

  console.log("→ building a slideshow");
  const { jobId: slideJob } = await createSlideshowJob({
    userId: user.id,
    channelId: money.id,
    title: "4 money habits that compound",
    narrate: true,
    slides: [
      { text: "4 money habits that compound", subtext: "nobody teaches these", query: "money dark cinematic" },
      { text: "Pay yourself first", subtext: "before any bill", query: "notebook pen desk" },
      { text: "Automate the transfer", subtext: "remove the decision", query: "phone banking app" },
      { text: "Raise it by 1% each year", subtext: "silent, painless", query: "city night skyline" },
    ],
  });
  await waitForJob(slideJob, "slideshow");

  console.log("→ creating the queue and posted history");
  const now = Date.now();
  const mk = (videoIdx: number, platform: string, status: string, hoursFromNow: number, caption: string) => {
    const v = videos[videoIdx];
    const scheduledAt = new Date(now + hoursFromNow * 3_600_000);
    const posted = status === "posted";
    return prisma.post.create({
      data: {
        userId: user.id,
        channelId: v.channelId,
        videoId: v.id,
        platform,
        caption,
        scheduledAt,
        status,
        postedAt: posted ? scheduledAt : null,
        externalId: posted ? `seed_${platform}_${videoIdx}` : null,
        externalUrl: posted ? `https://example.com/${platform}/${v.id}` : null,
        metricsJson: posted ? JSON.stringify(demoMetrics(`seed_${platform}_${videoIdx}`, scheduledAt)) : "{}",
        error: null,
      },
    });
  };

  const captions = videos.map((v) => `${v.title}\n\n${(JSON.parse(v.scriptJson).hashtags || []).join(" ")}`);
  await Promise.all([
    mk(0, "youtube", "posted", -22 * 24, captions[0]),
    mk(0, "tiktok", "posted", -20 * 24, captions[0]),
    mk(2, "youtube", "posted", -11 * 24, captions[2]),
    mk(2, "x", "posted", -10 * 24, captions[2]),
    mk(3, "instagram", "posted", -4 * 24, captions[3]),
    mk(1, "youtube", "approved", 3, captions[1]),
    mk(1, "instagram", "needs_approval", 8, captions[1]),
    mk(1, "tiktok", "needs_approval", 26, captions[1]),
    mk(3, "tiktok", "needs_approval", 30, captions[3]),
    mk(2, "threads", "needs_approval", 50, captions[2]),
    mk(0, "youtube", "skipped", -30 * 24, captions[0]),
  ]);

  console.log("→ syncing demo analytics");
  await refreshMetrics();

  const keyUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  const counts = {
    channels: await prisma.channel.count({ where: { userId: user.id } }),
    videos: await prisma.video.count({ where: { userId: user.id } }),
    posts: await prisma.post.count({ where: { userId: user.id } }),
    slideshows: await prisma.slideshow.count({ where: { userId: user.id } }),
  };

  console.log("\n✓ demo account ready");
  console.log(`  email:    ${DEMO.email}`);
  console.log(`  password: ${DEMO.password}`);
  console.log(`  plan:     ${keyUser.plan} · ${keyUser.credits} credits`);
  console.log(`  data:     ${counts.channels} channels · ${counts.videos} videos · ${counts.posts} posts · ${counts.slideshows} slideshow`);
  console.log("  open:     http://localhost:3000/login\n");
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
