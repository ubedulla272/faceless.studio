/**
 * Background worker: publishes approved posts when their slot arrives and
 * refreshes demo analytics. Run alongside `npm run dev`:
 *
 *   npm run worker
 *
 * In production you would run this as a separate process/cron (Railway, Fly,
 * a systemd unit, or `docker compose` service). It is deliberately a plain
 * Node process so it also works on a laptop.
 */
import { prisma } from "../src/lib/db";
import { processDuePosts, refreshMetrics } from "../src/lib/queue";

const INTERVAL = Number(process.env.WORKER_INTERVAL_MS || 30_000);
let running = true;

async function tick() {
  try {
    const due = await prisma.post.count({ where: { status: "approved", scheduledAt: { lte: new Date() } } });
    if (due) {
      const results = await processDuePosts(10);
      for (const r of results) {
        console.log(`[worker] ${r.id} -> ${r.ok ? `posted (${"mode" in r ? r.mode : "live"})` : `failed: ${"error" in r ? r.error : ""}`}`);
      }
    }
    await refreshMetrics();
  } catch (e) {
    console.error("[worker] tick failed", (e as Error).message);
  }
}

async function main() {
  console.log(`[worker] started · interval ${INTERVAL}ms`);
  await tick();
  while (running) {
    await new Promise((r) => setTimeout(r, INTERVAL));
    if (running) await tick();
  }
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    running = false;
    await prisma.$disconnect();
    process.exit(0);
  });
}

main();
