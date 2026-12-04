import { prisma, parseJson } from "./db";
import { publish, demoMetrics } from "./publishers";

/** Local weekday/hour/minute for an instant in a named IANA zone. */
export function localParts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const hour = Number(get("hour")) % 24;
  return { weekday: weekdayMap[get("weekday")] ?? 0, hour, minute: Number(get("minute")) };
}

/** Next `count` posting slots for a schedule, ascending from `from`. */
export function nextSlots(schedule: { daysOfWeek: string; timesUtc: string; timezone: string }, count: number, from = new Date()): Date[] {
  const days = schedule.daysOfWeek
    .split(",")
    .map((d) => Number(d.trim()))
    .filter((d) => !Number.isNaN(d));
  const times = schedule.timesUtc
    .split(",")
    .map((t) => t.trim())
    .filter((t) => /^\d{1,2}:\d{2}$/.test(t))
    .map((t) => {
      const [h, m] = t.split(":").map(Number);
      return { h, m };
    })
    .sort((a, b) => a.h - b.h || a.m - b.m);
  if (!days.length || !times.length) return [];

  const out: Date[] = [];
  const cursor = new Date(from.getTime());
  cursor.setUTCSeconds(0, 0);
  // scan up to 21 days, one minute at a time only around candidate hours
  for (let day = 0; day < 21 && out.length < count; day++) {
    for (const t of times) {
      if (out.length >= count) break;
      // build a UTC guess then adjust for the zone offset at that time
      const guess = new Date(cursor.getTime() + day * 86_400_000);
      guess.setUTCHours(t.h, t.m, 0, 0);
      // correct the offset: compare local hour to wanted hour
      for (let k = 0; k < 3; k++) {
        const lp = localParts(guess, schedule.timezone);
        const diff = (t.h - lp.hour) * 60 + (t.m - lp.minute);
        if (diff === 0) break;
        guess.setTime(guess.getTime() + diff * 60_000);
      }
      const lp = localParts(guess, schedule.timezone);
      if (lp.hour !== t.h || Math.abs(lp.minute - t.m) > 1) continue;
      if (!days.includes(lp.weekday)) continue;
      if (guess.getTime() <= from.getTime()) continue;
      if (out.some((d) => Math.abs(d.getTime() - guess.getTime()) < 60_000)) continue;
      out.push(new Date(guess.getTime()));
    }
  }
  return out.sort((a, b) => a.getTime() - b.getTime()).slice(0, count);
}

export function captionFor(video: { title: string; hook: string; scriptJson: string }, hashtags: string[]) {
  const script = parseJson<{ hashtags?: string[] }>(video.scriptJson, {});
  const tags = (script.hashtags?.length ? script.hashtags : hashtags).join(" ");
  return `${video.title}\n\n${tags}`.trim().slice(0, 2200);
}

/** Turns an instant into "YYYY-MM-DDTHH:mm" for <input type="datetime-local"> */
export function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export async function publishPost(postId: string) {
  const post = await prisma.post.findUniqueOrThrow({
    where: { id: postId },
    include: { video: true, channel: true },
  });
  if (!post.video?.mp4Path) {
    await prisma.post.update({ where: { id: postId }, data: { status: "failed", error: "Video file missing" } });
    return { ok: false, error: "Video file missing" };
  }
  const connection = await prisma.platformConnection.findUnique({
    where: { userId_platform: { userId: post.userId, platform: post.platform } },
  });

  await prisma.post.update({ where: { id: postId }, data: { status: "publishing", error: null } });
  const result = await publish({
    videoPath: post.video.mp4Path,
    thumbnailPath: post.video.thumbPath,
    title: post.video.title,
    description: post.caption,
    platform: post.platform,
    connection: connection ? { platform: connection.platform, mode: connection.mode, handle: connection.handle, credentialsJson: connection.credentialsJson } : null,
  });

  if (result.ok) {
    await prisma.post.update({
      where: { id: postId },
      data: {
        status: "posted",
        postedAt: new Date(),
        externalId: result.externalId || null,
        externalUrl: result.url || null,
        metricsJson: JSON.stringify(result.mode === "demo" ? demoMetrics(postId, new Date()) : {}),
        error: result.mode === "demo" ? "Demo publisher (no credentials)" : null,
      },
    });
  } else {
    await prisma.post.update({ where: { id: postId }, data: { status: "failed", error: result.error || "Publish failed" } });
  }
  return result;
}

/** Publishes every approved post whose slot has arrived. */
export async function processDuePosts(limit = 10) {
  const due = await prisma.post.findMany({
    where: { status: "approved", scheduledAt: { lte: new Date() } },
    orderBy: { scheduledAt: "asc" },
    take: limit,
  });
  const results = [];
  for (const p of due) results.push({ id: p.id, ...(await publishPost(p.id)) });
  return results;
}

/** Refreshes demo analytics for already-posted demo posts. */
export async function refreshMetrics() {
  const posts = await prisma.post.findMany({
    where: { status: "posted" },
    select: { id: true, postedAt: true, metricsJson: true, externalId: true, videoId: true, video: { select: { id: true } } },
    take: 500,
  });
  for (const p of posts) {
    const m = demoMetrics(p.id, p.postedAt);
    await prisma.post.update({ where: { id: p.id }, data: { metricsJson: JSON.stringify(m) } }).catch(() => {});
  }
  // aggregate onto videos so the library can show totals
  const videos = await prisma.video.findMany({ where: { posts: { some: { status: "posted" } } }, select: { id: true } });
  for (const v of videos) {
    const posts = await prisma.post.findMany({ where: { videoId: v.id, status: "posted" }, select: { metricsJson: true } });
    let views = 0,
      likes = 0,
      comments = 0,
      shares = 0;
    for (const p of posts) {
      const m = parseJson<{ views?: number; likes?: number; comments?: number; shares?: number }>(p.metricsJson, {});
      views += m.views || 0;
      likes += m.likes || 0;
      comments += m.comments || 0;
      shares += m.shares || 0;
    }
    await prisma.video.update({ where: { id: v.id }, data: { views, likes, comments, shares } }).catch(() => {});
  }
}
