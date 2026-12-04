import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { PATHS } from "../config";

/**
 * Publisher adapters.
 *
 * Mode is decided per platform connection:
 *   oauth / credentials -> real API call with the user's own free app
 *   demo                -> records a realistic post so queue -> approved ->
 *                          posted is fully demonstrable with no credentials
 *
 * Every adapter returns the same shape and never throws: a failure is a
 * { ok: false, error } result so the queue can retry it.
 */

export type Connection = {
  platform: string;
  mode: string;
  status?: string;
  handle: string;
  credentialsJson: string;
};

export type PublishInput = {
  videoPath: string;
  title: string;
  description: string;
  platform: string;
  connection?: Connection | null;
  thumbnailPath?: string | null;
};

export type PublishResult = {
  ok: boolean;
  mode: "live" | "demo";
  externalId?: string;
  url?: string;
  error?: string;
  details?: string;
};

const DEMO_BASE: Record<string, string> = {
  youtube: "https://youtube.com/shorts/",
  tiktok: "https://www.tiktok.com/@you/video/",
  instagram: "https://www.instagram.com/reel/",
  facebook: "https://www.facebook.com/reel/",
  threads: "https://www.threads.net/@you/post/",
  linkedin: "https://www.linkedin.com/feed/update/urn:li:share:",
  x: "https://x.com/you/status/",
};

export function demoUrl(platform: string, id: string) {
  return `${DEMO_BASE[platform] || "https://example.com/"}${id}`;
}

const demoId = () => `dm_${crypto.randomBytes(6).toString("hex")}`;

function creds(c: Connection | null | undefined): Record<string, string> {
  if (!c?.credentialsJson) return {};
  try {
    return JSON.parse(c.credentialsJson) as Record<string, string>;
  } catch {
    return {};
  }
}

async function fileBuffer(p: string) {
  return fs.readFile(p);
}

/* ------------------------------------------------------------------- youtube */

async function youtube(input: PublishInput, c: Connection): Promise<PublishResult> {
  const token = creds(c).access_token;
  if (!token) return { ok: false, mode: "live", error: "YouTube access token missing — reconnect the account" };
  try {
    const buf = await fileBuffer(input.videoPath);
    const boundary = `----faceless${crypto.randomBytes(8).toString("hex")}`;
    const metadata = {
      snippet: { title: input.title.slice(0, 95), description: input.description.slice(0, 4800), categoryId: "22" },
      status: { privacyStatus: "public", selfDeclaredMadeForKids: false },
    };
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: video/mp4\r\n\r\n`),
      buf,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const res = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
        "Content-Length": String(body.length),
      },
      body: new Uint8Array(body),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
    if (!res.ok || !data.id) return { ok: false, mode: "live", error: data.error?.message || `YouTube rejected the upload (${res.status})` };
    return { ok: true, mode: "live", externalId: data.id, url: `https://youtube.com/shorts/${data.id}` };
  } catch (e) {
    return { ok: false, mode: "live", error: (e as Error).message };
  }
}

/* ------------------------------------------------------------------------- X */

async function xPost(input: PublishInput, c: Connection): Promise<PublishResult> {
  const token = creds(c).access_token;
  if (!token) return { ok: false, mode: "live", error: "X access token missing — reconnect the account" };
  try {
    const buf = await fileBuffer(input.videoPath);
    const form = new FormData();
    form.append("media", new Blob([new Uint8Array(buf)], { type: "video/mp4" }), "short.mp4");
    form.append("media_category", "tweet_video");
    const up = await fetch("https://upload.twitter.com/1.1/media/upload.json", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const media = (await up.json().catch(() => ({}))) as { media_id_string?: string };
    if (!up.ok || !media.media_id_string) return { ok: false, mode: "live", error: "X media upload failed" };
    const res = await fetch("https://api.twitter.com/2/tweets", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text: input.description.slice(0, 260), media: { media_ids: [media.media_id_string] } }),
    });
    const data = (await res.json().catch(() => ({}))) as { data?: { id?: string }; detail?: string };
    if (!res.ok || !data.data?.id) return { ok: false, mode: "live", error: data.detail || "X rejected the post" };
    return { ok: true, mode: "live", externalId: data.data.id, url: `https://x.com/i/status/${data.data.id}` };
  } catch (e) {
    return { ok: false, mode: "live", error: (e as Error).message };
  }
}

/* ------------------------------------------------------------------- linkedin */

async function linkedin(input: PublishInput, c: Connection): Promise<PublishResult> {
  const { access_token: token, author_urn: author } = creds(c);
  if (!token || !author) return { ok: false, mode: "live", error: "LinkedIn token or author URN missing" };
  try {
    const buf = await fileBuffer(input.videoPath);
    const reg = await fetch("https://api.linkedin.com/v2/assets?action=registerUpload", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        registerUploadRequest: {
          recipes: ["urn:li:digitalmediaRecipe:feedshare-video"],
          owner: author,
          serviceRelationships: [{ relationshipType: "OWNER", identifier: "urn:li:userGeneratedContent" }],
        },
      }),
    });
    const regData = (await reg.json().catch(() => ({}))) as {
      value?: { uploadMechanism: { "com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest": { uploadUrl: string } }; asset: string };
    };
    const uploadUrl = regData.value?.uploadMechanism?.["com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest"]?.uploadUrl;
    const asset = regData.value?.asset;
    if (!uploadUrl || !asset) return { ok: false, mode: "live", error: "LinkedIn upload registration failed" };
    const up = await fetch(uploadUrl, { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: new Uint8Array(buf) });
    if (!up.ok) return { ok: false, mode: "live", error: "LinkedIn video upload failed" };
    const post = await fetch("https://api.linkedin.com/v2/ugcPosts", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-Restli-Protocol-Version": "2.0.0" },
      body: JSON.stringify({
        author,
        lifecycleState: "PUBLISHED",
        specificContent: {
          "com.linkedin.ugc.ShareContent": {
            shareCommentary: { text: input.description.slice(0, 2900) },
            shareMediaCategory: "VIDEO",
            media: [{ status: "READY", media: asset, title: { text: input.title.slice(0, 200) } }],
          },
        },
        visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" },
      }),
    });
    const data = (await post.json().catch(() => ({}))) as { id?: string };
    if (!post.ok || !data.id) return { ok: false, mode: "live", error: "LinkedIn rejected the post" };
    return { ok: true, mode: "live", externalId: data.id, url: `https://www.linkedin.com/feed/update/${data.id}` };
  } catch (e) {
    return { ok: false, mode: "live", error: (e as Error).message };
  }
}

/* ------------------------------------------------------------ meta (fb / ig) */

async function facebook(input: PublishInput, c: Connection): Promise<PublishResult> {
  const { access_token: token, page_id: pageId } = creds(c);
  if (!token || !pageId) return { ok: false, mode: "live", error: "Facebook page token or page id missing" };
  try {
    const buf = await fileBuffer(input.videoPath);
    const form = new FormData();
    form.append("source", new Blob([new Uint8Array(buf)], { type: "video/mp4" }), "short.mp4");
    form.append("description", input.description.slice(0, 5000));
    form.append("access_token", token);
    const res = await fetch(`https://graph.facebook.com/v21.0/${pageId}/videos`, { method: "POST", body: form });
    const data = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
    if (!res.ok || !data.id) return { ok: false, mode: "live", error: data.error?.message || "Facebook upload failed" };
    return { ok: true, mode: "live", externalId: data.id, url: `https://www.facebook.com/reel/${data.id}` };
  } catch (e) {
    return { ok: false, mode: "live", error: (e as Error).message };
  }
}

async function instagram(input: PublishInput, c: Connection): Promise<PublishResult> {
  const { access_token: token, ig_user_id: igId, public_video_url: publicUrl } = creds(c);
  if (!token || !igId) return { ok: false, mode: "live", error: "Instagram token or IG user id missing" };
  if (!publicUrl) {
    return {
      ok: false,
      mode: "live",
      error: "Instagram requires a public HTTPS video URL — set PUBLIC_BASE_URL (or Cloudflare Tunnel) so Meta can fetch the file",
    };
  }
  try {
    const create = await fetch(`https://graph.facebook.com/v21.0/${igId}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ media_type: "REELS", video_url: publicUrl, caption: input.description.slice(0, 2200), access_token: token }),
    });
    const created = (await create.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
    if (!created.id) return { ok: false, mode: "live", error: created.error?.message || "Instagram container creation failed" };
    const pub = await fetch(`https://graph.facebook.com/v21.0/${igId}/media_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creation_id: created.id, access_token: token }),
    });
    const published = (await pub.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
    if (!published.id) return { ok: false, mode: "live", error: published.error?.message || "Instagram publish failed" };
    return { ok: true, mode: "live", externalId: published.id, url: `https://www.instagram.com/reel/${published.id}` };
  } catch (e) {
    return { ok: false, mode: "live", error: (e as Error).message };
  }
}

async function threads(input: PublishInput, c: Connection): Promise<PublishResult> {
  const { access_token: token, threads_user_id: uid, public_video_url: publicUrl } = creds(c);
  if (!token || !uid) return { ok: false, mode: "live", error: "Threads token or user id missing" };
  if (!publicUrl) return { ok: false, mode: "live", error: "Threads requires a public HTTPS video URL — set PUBLIC_BASE_URL" };
  try {
    const create = await fetch(`https://graph.threads.net/v1.0/${uid}/threads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ media_type: "VIDEO", video_url: publicUrl, text: input.description.slice(0, 480), access_token: token }),
    });
    const created = (await create.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
    if (!created.id) return { ok: false, mode: "live", error: created.error?.message || "Threads container failed" };
    const pub = await fetch(`https://graph.threads.net/v1.0/${uid}/threads_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creation_id: created.id, access_token: token }),
    });
    const published = (await pub.json().catch(() => ({}))) as { id?: string };
    if (!published.id) return { ok: false, mode: "live", error: "Threads publish failed" };
    return { ok: true, mode: "live", externalId: published.id, url: `https://www.threads.net/@you/post/${published.id}` };
  } catch (e) {
    return { ok: false, mode: "live", error: (e as Error).message };
  }
}

async function tiktok(input: PublishInput, c: Connection): Promise<PublishResult> {
  const { access_token: token } = creds(c);
  if (!token) return { ok: false, mode: "live", error: "TikTok token missing — direct post needs an approved app" };
  try {
    const buf = await fileBuffer(input.videoPath);
    const init = await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        post_info: { title: input.description.slice(0, 2100), privacy_level: "PUBLIC_TO_EVERYONE" },
        source_info: { source: "FILE_UPLOAD", video_size: buf.length, chunk_size: buf.length, total_chunk_count: 1 },
      }),
    });
    const initData = (await init.json().catch(() => ({}))) as { data?: { publish_id?: string; upload_url?: string }; error?: { message?: string } };
    const uploadUrl = initData.data?.upload_url;
    if (!uploadUrl) return { ok: false, mode: "live", error: initData.error?.message || "TikTok init failed" };
    const up = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "video/mp4", "Content-Range": `bytes 0-${buf.length - 1}/${buf.length}` },
      body: new Uint8Array(buf),
    });
    if (!up.ok) return { ok: false, mode: "live", error: "TikTok upload failed" };
    return { ok: true, mode: "live", externalId: initData.data?.publish_id, url: "https://www.tiktok.com/@you" };
  } catch (e) {
    return { ok: false, mode: "live", error: (e as Error).message };
  }
}

/* ------------------------------------------------------------------- router */

export async function publish(input: PublishInput): Promise<PublishResult> {
  const conn = input.connection;
  if (!conn || conn.mode === "demo" || conn.status !== "connected") {
    // Demo publisher: keeps the whole queue -> approve -> posted loop real.
    await new Promise((r) => setTimeout(r, 700));
    const id = demoId();
    return {
      ok: true,
      mode: "demo",
      externalId: id,
      url: demoUrl(input.platform, id),
      details: "Demo publisher — no credentials configured. Connect the platform to publish for real.",
    };
  }
  const absolute = path.isAbsolute(input.videoPath) ? input.videoPath : path.join(PATHS.root, "public", input.videoPath);
  const withAbsolute = { ...input, videoPath: absolute };
  switch (input.platform) {
    case "youtube":
      return youtube(withAbsolute, conn);
    case "x":
      return xPost(withAbsolute, conn);
    case "linkedin":
      return linkedin(withAbsolute, conn);
    case "facebook":
      return facebook(withAbsolute, conn);
    case "instagram":
      return instagram(withAbsolute, conn);
    case "threads":
      return threads(withAbsolute, conn);
    case "tiktok":
      return tiktok(withAbsolute, conn);
    default:
      return { ok: false, mode: "live", error: `No adapter for ${input.platform}` };
  }
}

export const ADAPTERS = ["youtube", "tiktok", "instagram", "facebook", "threads", "linkedin", "x"];

/** Realistic demo analytics: grows with age, deterministic per post id. */
export function demoMetrics(seedId: string, postedAt: Date | null) {
  if (!postedAt) return { views: 0, likes: 0, comments: 0, shares: 0 };
  const ageH = Math.max(0.2, (Date.now() - postedAt.getTime()) / 3_600_000);
  const seed = [...seedId].reduce((a, c) => a + c.charCodeAt(0), 0);
  const ceiling = 900 + (seed % 6400);
  const views = Math.round(ceiling * (1 - Math.exp(-ageH / 28)) + (seed % 120));
  return {
    views,
    likes: Math.round(views * (0.045 + (seed % 40) / 1000)),
    comments: Math.round(views * (0.004 + (seed % 12) / 3000)),
    shares: Math.round(views * (0.005 + (seed % 9) / 4000)),
  };
}
