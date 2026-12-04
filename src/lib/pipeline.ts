import fs from "node:fs/promises";
import path from "node:path";
import { prisma, parseJson } from "./db";
import { PATHS, jobDir, publicUrl, absFromUrl } from "./config";
import { research, type Research } from "./research";
import { writeScript, splitSentences, type Script } from "./script";
import { synthesize, type TTSResult, type Word } from "./tts";
import { collectBroll, oneImage } from "./broll";
import { planShots, footageForShots } from "./footage";
import { buildAss, buildSlideAss, type CaptionOptions } from "./captions";
import { renderVideo, renderSlideshow, renderOver, renderFootage } from "./render";
import { charge, addCredits } from "./credits";
import { CREDIT_COST, NICHE_MAP, MUSIC_TRACKS, type StyleKey } from "./presets";
import { renderMapClip, renderMapStoryboard, resolveMapScene, type MapScene } from "./maps";
import { buildDocStoryboard, docScript, indiaChapters, synthesizeDoc, type DocChapter } from "./longform";
import { render3DClip } from "./lowpoly";
import { documentaryScript } from "./documentary";
import { buildCaptionTrack, needsCaptionTrack } from "./caption-track";

export type VideoOptions = {
  styleKey: StyleKey;
  captionStyle: string;
  captionAccent?: string;
  captionText?: string;
  captionWords?: number;
  fontScale?: number;
  musicTrack: string;
  musicVolume: number;
  effects: string[];
  voice: string;
  brollQueries: string[];
  brollProvider?: string;
  engine?: string;
  fallbackReason?: string;
  wordCount?: number;
  visual?: "broll" | "map" | "3d" | "footage";
  baseVideo?: string;
  mapScene?: MapScene;
  captionTrack?: string;
};

export const DEFAULT_OPTIONS = (over: Partial<VideoOptions> = {}): VideoOptions => ({
  styleKey: "cinematic",
  captionStyle: "bold-yellow",
  musicTrack: "ambient-focus",
  musicVolume: 0.16,
  effects: ["grain"],
  voice: "en-US-AriaNeural",
  brollQueries: ["abstract background"],
  ...over,
});

async function stage(jobId: string, stageName: string, progress: number, message: string) {
  await prisma.job.update({ where: { id: jobId }, data: { stage: stageName, progress, message, status: "running" } });
}

function musicPathFor(key: string) {
  const track = MUSIC_TRACKS.find((m) => m.key === key) ? key : "ambient-focus";
  return path.join(PATHS.music, `${track}.mp3`);
}

/** Splits a script into visual scenes with an image budget derived from length. */
function scenePlan(script: Script, durationSec: number) {
  const sentences = splitSentences(script.fullText);
  const count = Math.min(8, Math.max(3, Math.round(durationSec / 4.2)));
  const queries = script.brollQueries.length ? script.brollQueries : ["abstract background"];
  const scenes = Array.from({ length: count }, (_, i) => ({
    index: i,
    query: queries[i % queries.length],
  }));
  return { scenes, sentences };
}

/* ------------------------------------------------------------------ generate */

export async function createGenerationJob(opts: {
  userId: string;
  channelId: string;
  topic?: string;
  autoPublish?: boolean;
}): Promise<{ jobId: string; videoId: string }> {
  const channel = await prisma.channel.findFirstOrThrow({ where: { id: opts.channelId, userId: opts.userId } });
  const niche = NICHE_MAP[channel.nicheKey];
  const topic = (opts.topic || "").trim() || pickSeedTopic(channel.nicheKey, channel.nichePrompt);

  await charge(opts.userId, CREDIT_COST.generate, `Generate: ${topic}`);

  const video = await prisma.video.create({
    data: {
      userId: opts.userId,
      channelId: channel.id,
      title: topic.slice(0, 70),
      topic,
      status: "rendering",
    },
  });
  const job = await prisma.job.create({
    data: {
      userId: opts.userId,
      kind: "generate",
      status: "queued",
      payloadJson: JSON.stringify({ videoId: video.id, channelId: channel.id, topic, autoPublish: opts.autoPublish ?? false }),
      videoId: video.id,
      message: "Queued",
    },
  });

  void runGeneration(job.id).catch(async (e) => {
    console.error("[pipeline] generation crashed", e);
  });

  return { jobId: job.id, videoId: video.id };
}

export function pickSeedTopic(nicheKey: string, customPrompt: string) {
  const niche = NICHE_MAP[nicheKey];
  if (niche?.topics?.length) {
    const i = Math.floor(Math.random() * niche.topics.length);
    return niche.topics[i];
  }
  return customPrompt.slice(0, 80) || "A useful idea explained in 40 seconds";
}

export async function runGeneration(jobId: string) {
  const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
  const payload = parseJson<{ videoId: string; channelId: string; topic: string }>(job.payloadJson, {
    videoId: "",
    channelId: "",
    topic: "",
  });
  const channel = await prisma.channel.findUniqueOrThrow({ where: { id: payload.channelId } });
  const video = await prisma.video.findUniqueOrThrow({ where: { id: payload.videoId } });
  const workDir = jobDir(video.id + "/v1");
  let charged = true;

  try {
    await stage(jobId, "research", 5, `Researching "${payload.topic}"`);

    const researchResult: Research = await research(payload.topic, channel.nicheKey, channel.language);
    await stage(jobId, "research", 15, `${researchResult.facts.length} facts from ${researchResult.providers.length || 0} live sources`);

    // Long map videos are documentaries: chapters, not beats. The structure is
    // already written, so no LLM key is involved and the pacing is predictable.
    const isMap = channel.nicheKey === "maps";
    const docChapters: DocChapter[] | null = isMap && channel.targetSeconds >= 120 ? indiaChapters(channel.language) : null;

    await stage(jobId, "script", 20, docChapters ? `Planning ${docChapters.length} chapters` : "Writing hook, beats and payoff");
    const script = docChapters
      ? (docScript(docChapters) as Script)
      : channel.nicheKey === "documentary"
      ? documentaryScript({
          topic: payload.topic,
          research: researchResult,
          language: channel.language,
          targetSeconds: channel.targetSeconds,
        })
      : await writeScript({
          topic: payload.topic,
          nicheKey: channel.nicheKey,
          research: researchResult,
          targetSeconds: channel.targetSeconds,
          language: channel.language,
        });
    await prisma.video.update({
      where: { id: video.id },
      data: { title: script.title, hook: script.hook, scriptJson: JSON.stringify(script), researchJson: JSON.stringify(researchResult) },
    });
    await stage(jobId, "script", 30, `${script.wordCount} words · ${script.provider.startsWith("local") ? "local writer" : script.provider}`);

    await stage(jobId, "voice", 33, docChapters ? `Recording ${docChapters.length} chapters` : "Recording voiceover");
    let tts: TTSResult;
    let docVoice: Awaited<ReturnType<typeof synthesizeDoc>> | null = null;
    if (docChapters) {
      docVoice = await synthesizeDoc({
        chapters: docChapters,
        voice: channel.voiceId,
        workDir,
        onChapter: (i, secs) => {
          void stage(jobId, "voice", 33 + Math.round((i / docChapters.length) * 12), `Chapter ${i + 1}/${docChapters.length} voiced (${secs.toFixed(1)}s)`);
        },
      });
      tts = {
        audioPath: docVoice.audioPath,
        words: docVoice.words,
        durationSec: docVoice.durationSec,
        engine: docVoice.engine,
      };
    } else {
      tts = await synthesize({ text: script.fullText, voice: channel.voiceId, outDir: workDir });
    }
    const duration = tts.durationSec;
    await stage(
      jobId,
      "voice",
      45,
      tts.engine === "silent-fallback" ? "Voice service unreachable — captions-only render" : `Voice ready (${tts.engine}, ${duration.toFixed(1)}s)`,
    );

    const { scenes } = scenePlan(script, duration);
    const styleKey = (channel.stylePreset as StyleKey) || "cinematic";

    let broll: { images: { path: string }[]; provider: string } = { images: [], provider: "map" };
    let footageShots: { path: string; start: number; end: number }[] | null = null;
    let mapScene: MapScene | undefined;
    let mapClip: string | undefined;
    const is3D = styleKey === "3d";
    let threeClip: string | undefined;
    if (is3D) {
      await stage(jobId, "3d", 55, "Building the low-poly 3D scene");
      const clip = await render3DClip({ workDir, durationSec: duration, tag: channel.name });
      threeClip = clip.path;
      await stage(jobId, "3d", 58, "3D scene ready");
    } else if (isMap && docChapters && docVoice) {
      await stage(jobId, "map", 55, "Drawing the chapter map");
      const board = buildDocStoryboard({ chapters: docChapters, starts: docVoice.starts, durationSec: duration });
      const clip = await renderMapStoryboard({
        workDir,
        storyboard: board as unknown as Record<string, unknown>,
        timeoutMs: Math.max(300_000, duration * 12_000),
      });
      mapClip = clip.path;
      await stage(jobId, "map", 58, `${docChapters.length} chapters mapped · ${duration.toFixed(0)}s`);
    } else if (isMap) {
      await stage(jobId, "map", 55, "Drawing the map animation");
      mapScene = await resolveMapScene(script.title || payload.topic);
      await stage(jobId, "map", 58, `Map: ${mapScene.tag}`);
    } else {
      // Real footage first, cut to the script: every shot is chosen from the
      // words spoken over it and runs for exactly that window, so the picture
      // follows the narration instead of a fixed timer. Falls back to the CC0
      // plates when the catalogue or the network is unavailable.
      const shots = planShots(tts.words, duration);
      const foot = shots.length ? await footageForShots(shots, workDir, `${script.title} ${payload.topic}`).catch(() => []) : [];
      if (foot.length >= 3) {
        footageShots = foot.map((f) => ({ path: f.path, start: f.shot.start, end: f.shot.end }));
        broll = { images: [], provider: "mixkit-1080p" };
        await stage(jobId, "broll", 55, `${foot.length} shots cut to the script · 1080p`);
      } else {
        broll = await collectBroll({
          style: styleKey,
          queries: script.brollQueries,
          count: scenes.length,
          workDir,
          seed: payload.topic.length + scenes.length,
        });
        await stage(jobId, "broll", 55, `${broll.images.length} shots · ${broll.provider}`);
      }
    }

    const options = DEFAULT_OPTIONS({
      styleKey,
      captionStyle: channel.captionStyle,
      musicTrack: channel.musicTrack,
      musicVolume: 0.16,
      voice: channel.voiceId,
      brollQueries: script.brollQueries,
      brollProvider: broll.provider,
      engine: tts.engine,
      fallbackReason: tts.fallbackReason,
      wordCount: script.wordCount,
      visual: is3D ? "3d" : isMap ? "map" : footageShots ? "footage" : "broll",
      baseVideo: is3D ? "three3d.mp4" : isMap ? (mapClip ? "map-story.mp4" : "map.mp4") : undefined,
      mapScene,
    });

    await stage(jobId, "captions", 58, "Timing captions to the voice");
    const assPath = path.join(workDir, "captions.ass");
    let captionTrack: string | null = null;
    if (needsCaptionTrack(channel.language)) {
      await stage(jobId, "captions", 59, "Shaping captions for the script");
      captionTrack = await buildCaptionTrack({
        workDir,
        words: tts.words,
        durationSec: duration,
        styleKey: options.captionStyle,
        language: channel.language,
      });
    }
    // ASS is still produced: it is the seekable subtitle file and the fallback.
    await fs.writeFile(
      assPath,
      buildAss(tts.words, { styleKey: options.captionStyle } as CaptionOptions, duration),
      "utf8",
    );
    options.captionTrack = captionTrack || undefined;

    await stage(jobId, "render", 62, "Rendering 1080x1920 MP4");
    const out = is3D
      ? await renderOver({
          workDir,
          baseVideo: threeClip!,
          durationSec: duration,
          voicePath: tts.audioPath,
          musicPath: musicPathFor(options.musicTrack),
          assPath,
          captionTrack,
          styleKey,
          effects: options.effects,
          musicVolume: options.musicVolume,
        })
      : isMap
      ? await renderOver({
          workDir,
          baseVideo: mapClip || (await renderMapClip({ workDir, durationSec: duration, scene: mapScene! })).path,
          durationSec: duration,
          voicePath: tts.audioPath,
          musicPath: musicPathFor(options.musicTrack),
          assPath,
          captionTrack,
          styleKey,
          effects: options.effects,
          musicVolume: options.musicVolume,
        })
      : footageShots
      ? await renderFootage({
          workDir,
          shots: footageShots,
          durationSec: duration,
          voicePath: tts.audioPath,
          musicPath: musicPathFor(options.musicTrack),
          assPath,
          captionTrack,
          styleKey,
          effects: options.effects,
          musicVolume: options.musicVolume,
        })
      : await renderVideo({
          workDir,
          images: broll.images.map((i) => i.path),
          durationSec: duration,
          voicePath: tts.audioPath,
          musicPath: musicPathFor(options.musicTrack),
          assPath,
          captionTrack,
          styleKey,
          effects: options.effects,
          musicVolume: options.musicVolume,
          onProgress: (pct, note) => {
            void stage(jobId, "render", 62 + Math.round(pct * 0.3), note);
          },
        });

    const mp4Url = publicUrl(out.videoPath);
    const thumbUrl = publicUrl(out.thumbPath);

    await prisma.$transaction([
      prisma.video.update({
        where: { id: video.id },
        data: {
          status: "ready",
          durationSec: out.durationSec,
          mp4Path: mp4Url,
          thumbPath: thumbUrl,
          subtitlesPath: publicUrl(assPath),
          optionsJson: JSON.stringify({
            ...options,
            imageCount: broll.images.length,
            words: tts.words.slice(0, 900),
            captionsPreview: true,
          }),
        },
      }),
      prisma.videoVersion.create({
        data: {
          videoId: video.id,
          number: 1,
          mp4Path: mp4Url,
          thumbPath: thumbUrl,
          captionsAss: publicUrl(assPath),
          optionsJson: JSON.stringify(options),
          durationSec: out.durationSec,
        },
      }),
      prisma.job.update({
        where: { id: jobId },
        data: {
          status: "done",
          stage: "done",
          progress: 100,
          message: `Video ready · ${out.durationSec.toFixed(1)}s`,
          resultJson: JSON.stringify({ videoId: video.id, mp4: mp4Url, thumb: thumbUrl, provider: broll.provider, engine: tts.engine }),
        },
      }),
    ]);

    // library metrics start at zero; analytics shows real numbers once published
    await prisma.channel.update({ where: { id: channel.id }, data: { updatedAt: new Date() } }).catch(() => {});
    return { videoId: video.id };
  } catch (e) {
    const message = (e as Error).message || "Generation failed";
    console.error("[pipeline] failed", message);
    if (charged) {
      await addCredits(job.userId, CREDIT_COST.generate, "Refund: generation failed").catch(() => {});
    }
    await prisma.video.update({ where: { id: video.id }, data: { status: "failed" } }).catch(() => {});
    await prisma.job
      .update({ where: { id: jobId }, data: { status: "failed", stage: "failed", message, error: message } })
      .catch(() => {});
    throw e;
  }
}

/* ------------------------------------------------------------------ re-render */

export async function createRerenderJob(opts: { userId: string; videoId: string; options: Partial<VideoOptions> }): Promise<{ jobId: string }> {
  const video = await prisma.video.findFirstOrThrow({ where: { id: opts.videoId, userId: opts.userId } });
  if (!video.mp4Path) throw new Error("Video has no render yet");
  await charge(opts.userId, CREDIT_COST.rerender, `Studio re-render: ${video.title}`);
  const job = await prisma.job.create({
    data: {
      userId: opts.userId,
      kind: "rerender",
      status: "queued",
      payloadJson: JSON.stringify({ videoId: video.id, options: opts.options }),
      videoId: video.id,
      message: "Queued",
    },
  });
  void runRerender(job.id).catch((e) => console.error("[pipeline] rerender crashed", e));
  return { jobId: job.id };
}

export async function runRerender(jobId: string) {
  const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
  const { videoId, options: patch } = parseJson<{ videoId: string; options: Partial<VideoOptions> }>(job.payloadJson, { videoId: "", options: {} });
  const video = await prisma.video.findUniqueOrThrow({ where: { id: videoId }, include: { versions: true, channel: true } });
  const script = parseJson<Script>(video.scriptJson, {} as Script);
  const prev = parseJson<VideoOptions & { words?: Word[] }>(video.optionsJson, { words: [] } as never);
  const merged: VideoOptions = { ...DEFAULT_OPTIONS(prev as Partial<VideoOptions>), ...patch };
  const words: Word[] = prev.words || [];

  const versions = await prisma.videoVersion.count({ where: { videoId } });
  const vNum = versions + 1;
  const workDir = jobDir(`${videoId}/v${vNum}`);
  const srcDir = path.dirname(absFromUrl(video.mp4Path || ""));
  let charged = true;

  try {
    if (!words.length) throw new Error("Original word timings missing — regenerate the video");
    await stage(jobId, "prepare", 6, `Version ${vNum}`);

    const prevVisual = (prev as VideoOptions & { visual?: string }).visual;
    const is3DCut = prevVisual === "3d";
    const isMapCut = prevVisual === "map";
    let files: string[] = [];
    if (is3DCut) {
      await fs.copyFile(path.join(srcDir, "three3d.mp4"), path.join(workDir, "three3d.mp4"));
    } else if (isMapCut) {
      // single-scene map shorts write map.mp4; long-form documentaries write
      // map-story.mp4 — reuse whichever the original cut was built from.
      const base = (await fs.readdir(srcDir)).includes("map-story.mp4") ? "map-story.mp4" : "map.mp4";
      await fs.copyFile(path.join(srcDir, base), path.join(workDir, base));
      (prev as VideoOptions & { baseVideo?: string }).baseVideo = base;
    } else {
      // reuse the B-roll chosen for the original cut
      files = (await fs.readdir(srcDir)).filter((f) => /^broll-\d+\.jpg$/.test(f)).sort();
      if (!files.length) throw new Error("Original B-roll frames missing");
      for (const f of files) await fs.copyFile(path.join(srcDir, f), path.join(workDir, f));
    }

    await fs.copyFile(path.join(srcDir, "voice.mp3"), path.join(workDir, "voice.mp3")).catch(() => {});
    const duration = video.durationSec - 0.9;

    await stage(jobId, "captions", 14, "Rebuilding captions");
    const assPath = path.join(workDir, "captions.ass");
    await fs.writeFile(
      assPath,
      buildAss(words, {
        styleKey: merged.captionStyle,
        accentHex: merged.captionAccent,
        textHex: merged.captionText,
        maxWords: merged.captionWords,
        fontScale: merged.fontScale,
      } as CaptionOptions, duration),
      "utf8",
    );
    let captionTrack: string | null = null;
    if ((prev as VideoOptions).captionTrack) {
      captionTrack = await buildCaptionTrack({
        workDir,
        words,
        durationSec: duration,
        styleKey: merged.captionStyle,
        language: video.channel.language,
        accentHex: merged.captionAccent,
        textHex: merged.captionText,
        fontScale: merged.fontScale,
      });
      merged.captionTrack = captionTrack;
    }

    await stage(jobId, "render", 20, "Re-rendering");
    const out = isMapCut || is3DCut
      ? await renderOver({
          workDir,
          baseVideo: is3DCut ? "three3d.mp4" : (prev as VideoOptions & { baseVideo?: string }).baseVideo || "map.mp4",
          durationSec: duration,
          voicePath: path.join(workDir, "voice.mp3"),
          musicPath: musicPathFor(merged.musicTrack),
          assPath,
          captionTrack,
          styleKey: merged.styleKey,
          effects: merged.effects,
          musicVolume: merged.musicVolume,
          outName: "video.mp4",
        })
      : await renderVideo({
          workDir,
          images: files.map((f) => path.join(workDir, f)),
          durationSec: duration,
          voicePath: path.join(workDir, "voice.mp3"),
          musicPath: musicPathFor(merged.musicTrack),
          assPath,
          captionTrack,
          styleKey: merged.styleKey,
          effects: merged.effects,
          musicVolume: merged.musicVolume,
          outName: "video.mp4",
          onProgress: (p, note) => void stage(jobId, "render", 20 + Math.round(p * 0.6), note),
        });

    const mp4Url = publicUrl(out.videoPath);
    const thumbUrl = publicUrl(out.thumbPath);
    await prisma.$transaction([
      prisma.video.update({
        where: { id: video.id },
        data: {
          mp4Path: mp4Url,
          thumbPath: thumbUrl,
          status: "ready",
          durationSec: out.durationSec,
          optionsJson: JSON.stringify({ ...merged, ...prev, ...merged, words }),
        },
      }),
      prisma.videoVersion.create({
        data: {
          videoId: video.id,
          number: vNum,
          mp4Path: mp4Url,
          thumbPath: thumbUrl,
          captionsAss: publicUrl(assPath),
          optionsJson: JSON.stringify(merged),
          durationSec: out.durationSec,
        },
      }),
      prisma.job.update({
        where: { id: jobId },
        data: { status: "done", stage: "done", progress: 100, message: `Version ${vNum} ready`, resultJson: JSON.stringify({ videoId, mp4: mp4Url }) },
      }),
    ]);
    return { videoId };
  } catch (e) {
    const message = (e as Error).message || "Re-render failed";
    if (charged) await addCredits(job.userId, CREDIT_COST.rerender, "Refund: re-render failed").catch(() => {});
    await prisma.job.update({ where: { id: jobId }, data: { status: "failed", stage: "failed", error: message, message } }).catch(() => {});
    throw e;
  }
}

/* ------------------------------------------------------------------ slideshow */

export type SlideInput = { text: string; subtext?: string; query: string; imagePath?: string };

export async function createSlideshowJob(opts: {
  userId: string;
  channelId: string;
  title: string;
  slides: SlideInput[];
  styleKey?: StyleKey;
  musicTrack?: string;
  narrate?: boolean;
}): Promise<{ jobId: string; slideshowId: string }> {
  const channel = await prisma.channel.findFirstOrThrow({ where: { id: opts.channelId, userId: opts.userId } });
  await charge(opts.userId, CREDIT_COST.slideshow, `Slideshow: ${opts.title}`);
  const slideshow = await prisma.slideshow.create({
    data: {
      userId: opts.userId,
      channelId: channel.id,
      title: opts.title,
      slidesJson: JSON.stringify(opts.slides),
      status: "rendering",
    },
  });
  const job = await prisma.job.create({
    data: {
      userId: opts.userId,
      kind: "slideshow",
      status: "queued",
      payloadJson: JSON.stringify({ slideshowId: slideshow.id, ...opts }),
      message: "Queued",
    },
  });
  void runSlideshow(job.id).catch((e) => console.error("[pipeline] slideshow crashed", e));
  return { jobId: job.id, slideshowId: slideshow.id };
}

export async function runSlideshow(jobId: string) {
  const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
  const payload = parseJson<{
    slideshowId: string;
    channelId: string;
    title: string;
    slides: SlideInput[];
    styleKey?: StyleKey;
    musicTrack?: string;
    narrate?: boolean;
  }>(job.payloadJson, { slideshowId: "", channelId: "", title: "", slides: [] });

  const channel = await prisma.channel.findUniqueOrThrow({ where: { id: payload.channelId } });
  const workDir = jobDir(job.id);
  const styleKey = (payload.styleKey || channel.stylePreset || "cinematic") as StyleKey;

  try {
    await stage(jobId, "broll", 8, "Collecting slide images");
    const images: { path: string; source: string }[] = [];
    for (let i = 0; i < payload.slides.length; i++) {
      const s = payload.slides[i];
      if (s.imagePath) {
        const dest = path.join(workDir, `slide-img-${i}.jpg`);
        await fs.copyFile(s.imagePath, dest);
        images.push({ path: dest, source: "upload" });
      } else {
        const im = await oneImage({ style: styleKey, query: s.query || s.text, workDir, index: i, seed: 11 });
        images.push(im);
      }
    }

    // durations: honour narration when enabled, otherwise a readable pace
    let total = 0;
    let voicePath: string | null = null;
    let narration: TTSResult | null = null;
    if (payload.narrate) {
      await stage(jobId, "voice", 30, "Recording narration");
      const text = payload.slides.map((s) => `${s.text}. ${s.subtext || ""}`.trim()).join(" ");
      narration = await synthesize({ text, voice: channel.voiceId, outDir: workDir });
      total = narration.durationSec;
    }
    const weights = payload.slides.map((s) => Math.max(12, (s.text + " " + (s.subtext || "")).length));
    const weightSum = weights.reduce((a, b) => a + b, 0);
    if (!total) total = Math.max(6, payload.slides.length * 3.4);
    const durations = weights.map((w) => (w / weightSum) * total);
    let cursor = 0;
    const slideCaps = payload.slides.map((s, i) => {
      const start = cursor;
      cursor += durations[i];
      return { text: s.text, subtext: s.subtext, start, end: cursor };
    });

    const assPath = path.join(workDir, "slides.ass");
    await fs.writeFile(assPath, buildSlideAss(slideCaps, channel.captionStyle, total), "utf8");

    await stage(jobId, "render", 55, "Rendering slideshow");
    const out = await renderSlideshow({
      workDir,
      slides: payload.slides.map((s, i) => ({ image: images[i].path, text: s.text, subtext: s.subtext, duration: durations[i] })),
      assPath,
      musicPath: musicPathFor(payload.musicTrack || channel.musicTrack),
      voicePath: narration?.audioPath ?? null,
      styleKey,
      onProgress: (p, n) => void stage(jobId, "render", 55 + Math.round(p * 0.35), n),
    });

    const url = publicUrl(out.videoPath);
    await prisma.$transaction([
      prisma.slideshow.update({ where: { id: payload.slideshowId }, data: { status: "ready", videoPath: url } }),
      prisma.job.update({
        where: { id: jobId },
        data: { status: "done", stage: "done", progress: 100, message: "Slideshow ready", resultJson: JSON.stringify({ slideshowId: payload.slideshowId, video: url }) },
      }),
    ]);
    return { url };
  } catch (e) {
    const message = (e as Error).message || "Slideshow failed";
    await addCredits(job.userId, CREDIT_COST.slideshow, "Refund: slideshow failed").catch(() => {});
    await prisma.slideshow.update({ where: { id: payload.slideshowId }, data: { status: "failed" } }).catch(() => {});
    await prisma.job.update({ where: { id: jobId }, data: { status: "failed", stage: "failed", error: message, message } }).catch(() => {});
    throw e;
  }
}
