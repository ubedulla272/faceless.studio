# faceless.studio

A complete, self-hosted clone of a faceless-video SaaS: research a niche, write a script, voice it, caption it, cut it with B-roll, then queue, approve and publish it to seven platforms.

Everything runs on a **zero-cost stack** — no paid API key is required for any part of the product. Every external service has a free tier, a free public endpoint, an open-source local binary, or a built-in deterministic fallback. Where a paid provider makes sense, it is a one-line env swap.

```
niche → research (Wikipedia · Google Trends · Reddit · Autocomplete)
      → script (Groq · Gemini · OpenRouter free · or local writer)
      → voiceover (edge-tts neural voices · 15 languages)
      → word-timed ASS captions
      → B-roll (Pexels · Pixabay free keys · or bundled CC0 plates)
      → FFmpeg: Ken Burns + crossfade + ducked music + 1080×1920 H.264
      → library → Studio re-render → schedule → approve → publish
```

---

## Quick start

```bash
git clone <this repo> faceless && cd faceless
npm install          # installs Next.js, Prisma, everything
npm run setup        # .env + SQLite schema + asset pack + demo seed
npm run dev          # http://localhost:3000
```

That's it. `npm run setup` also renders four real videos and a slideshow for the demo account, so first load already has a library, queue and analytics.

**Demo login:** `demo@faceless.studio` / `demo12345`

Separate terminal, optional but needed for scheduled publishing:

```bash
npm run worker       # publishes approved posts when their slot arrives
```

Requirements: **Node 20+**, **FFmpeg 6+** (with libass + libx264), **Python 3.9+** with `edge-tts` for the default voice engine.

```bash
# Debian/Ubuntu
sudo apt install ffmpeg python3-pip && pip3 install edge-tts
# macOS
brew install ffmpeg && pip3 install edge-tts
```

No key? No problem. With `edge-tts` missing, renders fall back to script-aligned captions on a silent track and the UI labels the job; with no LLM key, a deterministic local script writer is used; with no stock key, the bundled CC0 plates are used.

---

## What is in the box

| Area | Route | What actually works |
|---|---|---|
| Landing / pricing | `/`, `/pricing` | Marketing pages, monthly↔yearly toggle (17% off), plan cards |
| Auth | `/login`, `/signup` | Self-hosted JWT + bcrypt in httpOnly cookies, no auth vendor |
| Dashboard | `/app` | Stats, recent renders, queue, pipeline status, credits |
| Onboarding | `/app/channels/new` | 29 niches, custom prompt, 8 visual styles, 6 caption presets, 32 voices with audio previews, target length, languages |
| Channels | `/app/channels/[id]` | Per-channel config, posting schedule editor (days, times, timezone, platforms, approval) |
| Library | `/app/videos` | Filter by channel/status, real thumbnails |
| Video + Studio | `/app/videos/[id]` | `<video>` player, caption style/colour/size/words, music bed + level, effects, **real re-render** with version history |
| Script tab | same | Hook / beats / payoff, the research sources actually used |
| Publish tab | same | Multi-platform queueing, caption editing, next-slot or immediate |
| Slideshow studio | `/app/slideshows/new` | Text + image prompts → narrated carousel with progress bar |
| Map documentaries (long-form) | `/app/channels/[id]` → generate | 2–8 minute chaptered map video: per-chapter narration, per-chapter camera, chapter cards, progress strip |
| 3D animation style | `/app/channels/new` → style **Low-poly 3D** | Real software-rendered 3D scene (shaded blocks, orbiting camera) instead of stock plates |
| Approval queue | `/app/queue` | Approve, edit caption inline, skip, publish now, retry failed |
| Calendar | `/app/calendar` | Month grid of scheduled + published posts by platform |
| Analytics | `/app/analytics` | Views/likes/engagement, 14-day chart, per-platform, per-channel |
| Connections | `/app/connections` | 7 platforms: demo mode or paste your own token |
| Settings | `/app/settings` | Plan/credits/invoices, API keys, CLI snippet, provider status |
| REST API | `/api/v1/*` | Channels, generate, jobs, videos, posts (Bearer key) |
| CLI | `cli/faceless.ts` | login, channels, generate, watch, videos, posts, approve, publish |

---

## Architecture

```
src/
  app/
    (marketing) page.tsx, pricing/        ← landing + pricing
    login/ signup/                        ← auth screens
    app/                                  ← authenticated shell (sidebar)
      page.tsx                            ← dashboard
      channels/ videos/ slideshows/       ← product screens
      queue/ calendar/ analytics/
      connections/ settings/
    api/                                  ← route handlers
      v1/                                 ← public REST API (API keys)
      generate/ jobs/ videos/ posts/ ...
  components/                             ← client UI (wizard, studio, queue…)
  lib/
    pipeline.ts   orchestration: research→script→tts→broll→captions→render
    research.ts   Wikipedia / Trends RSS / Reddit / Autocomplete adapters
    llm.ts        Groq · Gemini · OpenRouter (all free tier) + fallback
    script.ts     prompt + deterministic local writer
    tts.ts        edge-tts (word boundaries) → Piper → silent fallback
    longform.ts   chaptered documentaries: chapter scripts, per-chapter voice,
                  joined track, scene timings for the map renderer
    captions.ts   ASS builder: karaoke word highlight, slideshow captions
    broll.ts      Pexels / Pixabay download → bundled CC0 plates
    render.ts     two-pass FFmpeg: Ken Burns clips → xfade + ASS + audio mix
    lowpoly.ts    low-poly 3D visual (scripts/lowpoly.py)
    documentary.ts authored documentary shorts + research-driven fallback
    queue.ts      slot solver (timezone-aware), publish, worker tick
    publishers/   YouTube, X, LinkedIn, Meta, Threads, TikTok, Demo
    credits.ts auth.ts config.ts db.ts presets.ts presets
scripts/
  gen_assets.py   generates the bundled CC0 image + music pack
  tts_edge.py     edge-tts bridge emitting real word timings
  seed.ts         demo tenant with real renders
  smoke.ts        proves a playable MP4 comes out
  worker.ts       scheduled publishing loop
  setup.mjs       one-command install
prisma/schema.prisma  13 models, every row scoped by userId
```

### The render, step by step

1. **Research** — parallel fetch of Wikipedia REST summary + Action API search, Google Trends RSS, Reddit public JSON (optional OAuth), and Google Autocomplete. Each is time-boxed to 6s; failures degrade gracefully. A curated fact pack per niche fills any gap.
2. **Script** — one JSON prompt to the first available free LLM. Validated and normalised; on failure the local writer composes hook → beats → payoff from the research facts and the niche angle.
3. **Voice** — `edge-tts` streams MP3 **and** `WordBoundary` events, so captions use real word timings (not estimates). 32 curated voices across 15 languages.
4. **Captions** — ASS file with per-word highlight events, two-line wrapping, six style presets, optional colour/size/word-count overrides.
5. **B-roll** — Pexels/Pixabay if keyed (portrait, downloaded and cached per job), otherwise the bundled procedural CC0 pack for the channel's visual style.
6. **Render** — pass 1 encodes one Ken Burns clip per plate (alternating push/pull + drift); pass 2 cross-fades them, applies the style grade + effects, burns the ASS captions, mixes voice with sidechain-ducked music, loudness-normalises to −14 LUFS, and writes 1080×1920 H.264/AAC with `+faststart`.
7. **Library** — MP4 + thumbnail + version row; credits are charged up-front and **refunded automatically** if any stage throws.

Renders take ~40–80s on a 4-core laptop for a 30s video.

---


### Map animation (geography niche)

A `maps` niche renders **real animated maps** instead of stock B-roll:

- Geometry: Natural Earth 1:110m country outlines, public domain, shipped in `assets/geo` (no tile server, no map API, no key).
- Renderer: `scripts/map_anim.py` draws every frame with Pillow — a camera that eases from a world view into the target region, the focus country outlined in the accent colour, an animated dashed route with end markers, a "no road" cross, a live scale bar and a corner tag.
- Composition: `renderOver()` lays the graded captions, voiceover and ducked music on top of that clip, so Studio re-renders and scheduling work exactly like a normal video.
- Scene selection: `src/lib/maps.ts` matches the topic against a gazetteer built from the same GeoJSON, plus hand-tuned set pieces (Darién Gap, Suez, the Berlin Wall) with their own camera, route and label.

Try: **New channel → Geography & Maps → Generate "The Darién Gap"**.

### Long-form map documentaries (2–8 minutes)

A 30-second short is one camera move. A five-minute map video is not — it is a
sequence of chapters, each with its own geography, its own camera path and its
own block of narration. Set a map channel's **target length to 120 seconds or
more** and the pipeline switches to documentary mode:

- **Chapters, not beats.** `src/lib/longform.ts` ships authored chapter sets
  (the Hindi *India* set: shape of the country → Himalaya → monsoon → Thar →
  the Gangetic plain → Deccan → Western Ghats → Siliguri Corridor → coast →
  islands → why the map explains the history). No LLM key is involved, so the
  pacing and the facts are fixed and reviewable.
- **Each chapter is voiced separately**, so edge-tts gives a real duration for
  every chapter. They are joined with a short breath into one track, and the
  word timings are shifted by each chapter's offset.
- **The map follows the narration, not a guess.** The measured chapter starts
  become a storyboard (`scripts/map_anim.py --storyboard`): scene boundaries,
  per-scene camera ease, focus countries, routes, pins and labels. Chapter
  titles and numbers sit top-left, and a thin strip at the bottom tracks the
  whole video's progress.
- **Everything downstream is unchanged** — Devanagari captions, ducked music,
  Studio re-renders, scheduling, publishing.

```bash
npx tsx scripts/render-doc.ts "भारत का भूगोल" 300   # 5-minute Hindi India map film
```

Roughly 12–20 minutes on 4 cores for a 5-minute film, almost all of it map
frame drawing.


### Non-Latin scripts (Hindi, Bengali, Tamil, Arabic, Thai…)

Set a channel's language to `hi-IN` (or another) and the pipeline switches more than the voice:

- **Research** reads the matching Wikipedia edition (e.g. `hi.wikipedia.org`), including Devanagari danda sentence splitting, and skips the English curated pack.
- **Script** uses a Hindi writer with its own hooks, framing, payoff and CTA built from those Hindi facts — the narration is Hindi, not English read aloud in a Hindi accent.
- **Captions**: libass on this FFmpeg build does not shape Indic conjuncts (you get dotted circles), so for these languages the captions are rasterised by Pillow/Raqm into a transparent QuickTime clip (`scripts/caption_track.py`) and composited by the renderer. Word timings come from the same TTS boundaries, so they stay in sync, and the ASS file is still written for downloads.

Try: **New channel → Geography & Maps → language Hindi → Generate "सिलीगुड़ी कॉरिडोर"**.

### Low-poly 3D animation

`scripts/lowpoly.py` is a small software 3D renderer, so a "3D animated" video
needs no Blender, no GPU and no key:

- geometry: boxes, cylinders (with caps), spheres and extruded triangles built in
  world space;
- lighting: every face shaded by `normal · light`, edges drawn a shade darker so
  the low-poly facets read;
- camera: a perspective camera that orbits and pushes in over the clip, with
  painter's-algorithm depth sorting (no z-buffer to get wrong);
- motion: objects pop in with a back-ease, the growth staircase builds bar by bar,
  a play button floats above it.

Set a channel's visual style to **Low-poly 3D** (niche *Documentary / 3D*) and
the pipeline renders one continuous 3D clip and lays voice, captions and music
on top exactly like the map renderer. The authored documentary writer lives in
`src/lib/documentary.ts`; unknown topics fall back to a calm, research-driven
narration.

### Satellite zoom (real imagery, no key)

`scripts/satellite_zoom.py` renders a camera drop from orbit onto a country
using **NASA GIBS Blue Marble** tiles — public domain, no account, no API key:

- the WMTS `epsg4326` grid is downloaded once per render and stitched into two
  mosaics (a wide one for the opening, a fine one for the close-up);
- the camera zooms from a continent-scale view down to the country, easing in
  and handing over between mosaics while it is moving fastest;
- the country outline is drawn in first, then the flag wipes down over it,
  clipped to the real border — not a rectangle;
- output is silent by design (`-an`), 1080×1920, H.264.

India's outline merges the claimed areas shipped in `assets/geo/india_claims.json`
(Natural Earth 10m disputed areas, public domain) so the flag follows the claim
line rather than the de-facto one.

```bash
npm run sat -- IND 10     # 10-second silent satellite zoom on India
```

## Environment variables

Copy `.env.example` → `.env` (setup does this). Every value is optional except the first three.

### Core

| Var | Default | Notes |
|---|---|---|
| `DATABASE_URL` | `file:./data/faceless.db` | SQLite. Swap to Postgres by changing the provider + URL. |
| `JWT_SECRET` | generated by setup | Any long random string. |
| `APP_URL` | `http://localhost:3000` | Used in billing redirects and for public render URLs. |

### Script writing (all free tiers, no card)

| Var | Where to get it free |
|---|---|
| `GROQ_API_KEY` | https://console.groq.com/keys — free tier, very fast Llama 3.3 70B |
| `GEMINI_API_KEY` | https://aistudio.google.com/apikey — free tier |
| `OPENROUTER_API_KEY` | https://openrouter.ai/keys — free `:free` models |

Priority is Groq → Gemini → OpenRouter. With none set, the local writer runs.

### Voice

| Var | Notes |
|---|---|
| `EDGE_TTS_PYTHON` | Python binary that has `edge-tts` installed. No key, no quota. |
| `PIPER_BIN` / `PIPER_VOICE` | Optional fully-offline neural TTS (`pip install piper-tts`). Used when edge-tts can't reach the network. |

### B-roll

| Var | Where to get it free |
|---|---|
| `PEXELS_API_KEY` | https://www.pexels.com/api/new/ — free, instant |
| `PIXABAY_API_KEY` | https://pixabay.com/api/docs/ — free |

### Billing

| Var | Where |
|---|---|
| `STRIPE_SECRET_KEY` | https://dashboard.stripe.com/test/apikeys — **test mode** |
| `STRIPE_PRICE_CREATOR_MONTHLY` … `STRIPE_PRICE_STUDIO_YEARLY` | Create four prices in test mode, paste the `price_…` ids |

Without these, `/api/billing/checkout` uses the mock path: it writes an invoice, upgrades the plan and grants credits instantly.

### Publishing (each needs your own free developer app)

| Platform | Env | Free app |
|---|---|---|
| YouTube Shorts | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` | console.cloud.google.com → YouTube Data API v3 (free quota) |
| X | `X_CLIENT_ID`, `X_CLIENT_SECRET` | developer.x.com — free tier |
| LinkedIn | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | developer.linkedin.com |
| Facebook Reels | `META_CLIENT_ID`, `META_CLIENT_SECRET` | developers.facebook.com |
| Instagram Reels | same Meta app (+ `ig_user_id`, public video URL) | developers.facebook.com |
| Threads | `THREADS_CLIENT_ID`, `THREADS_CLIENT_SECRET` | developers.facebook.com → Threads API |
| TikTok | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | developers.tiktok.com (direct post needs approval) |

`/app/connections` lets you paste a token directly (no OAuth round-trip needed to test), or keep the platform in **demo mode**.

---

## Real vs demo — the honest list

**Real, no credentials needed**
- Research from live public sources (Wikipedia, Google Trends RSS, Autocomplete). Reddit works from residential IPs and always with a free OAuth app.
- Script writing (local deterministic writer; add a free LLM key for better prose).
- Neural voiceover with real word timings.
- Caption timing, styling, karaoke highlighting.
- FFmpeg render: Ken Burns, crossfades, grade, grain/vignette, ducked music, loudness normalisation, 1080×1920 H.264.
- Studio re-render (new MP4 each time, versioned), slideshow render.
- Multi-tenant auth, credits with refunds, schedules in real timezones, queue, approval, analytics aggregation.

**Real, but needs your free credentials**
- Publishing to any of the seven platforms. Adapters make genuine API calls — YouTube resumable multipart, X chunked media upload, LinkedIn assets+ugcPosts, Meta Graph video, Threads container+publish, TikTok init+upload. Untested against live APIs in this build (no app credentials here), so expect to debug quota/scopes on first connect.
- Stripe checkout (test mode).

**Deliberately demo**
- **Publisher demo mode**: no credentials → records a post with a realistic external URL and simulated metrics, so `queue → approve → posted` is demonstrable. Metrics are labelled "simulated" in Analytics.
- **Bundled B-roll**: 48 abstract plates generated by `scripts/gen_assets.py` (CC0, original). They are backgrounds, not literal stock footage — add Pexels/Pixabay for real footage.
- **Bundled music**: four procedurally synthesised beds, CC0 by construction.
- **Voice cloning**: not enabled. The TTS layer is an adapter; cloning needs a provider plus the speaker's consent, and the UI says so.

### Swaps to paid providers (one line each)

| Free default | Paid swap | How |
|---|---|---|
| Groq/Llama 3.3 70B | OpenAI GPT / Claude | Set `LLM_BASE_URL`/`LLM_MODEL` in `src/lib/llm.ts` (OpenAI-compatible call already in place) |
| edge-tts | ElevenLabs / PlayHT | Replace `synthesize()` in `src/lib/tts.ts`; keep the `{audioPath, words[], durationSec}` shape |
| Bundled plates | Pexels/Pixabay (free) → Shutterstock (paid) | `broll.ts` has one `collectBroll` entry point |
| SQLite | Postgres / MySQL | Change `datasource` in `prisma/schema.prisma`, run `prisma migrate` |
| Local disk renders | S3 / R2 | `publicUrl()` + `jobDir()` in `src/lib/config.ts` |
| Demo publisher | the same adapters with real tokens | connect on `/app/connections` |

---

## REST API

Create a key in **Settings → API keys**, then:

```bash
export FACELESS_API_KEY=fl_live_…
curl -s localhost:3000/api/v1/channels | jq
curl -s -X POST localhost:3000/api/v1/generate \
  -H "Authorization: Bearer $FACELESS_API_KEY" -H 'Content-Type: application/json' \
  -d '{"channelId":"…","topic":"Why index funds win"}' | jq
curl -s localhost:3000/api/v1/jobs/<jobId> | jq '.data | {status, progress, message}'
```

| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/api/v1/channels` | list / create |
| POST | `/api/v1/generate` | queue a render → `{jobId, videoId}` |
| GET | `/api/v1/jobs/:id` | poll progress |
| GET | `/api/v1/videos` `?channelId&limit` | list renders |
| GET | `/api/v1/videos/:id` | one video with versions |
| GET/POST | `/api/v1/posts` | queue list / queue a post |
| PATCH | `/api/v1/posts/:id` | `{action:"approve"\|"publish"}` |

## CLI

```bash
npx tsx cli/faceless.ts login --email demo@faceless.studio
npx tsx cli/faceless.ts channels
npx tsx cli/faceless.ts generate --channel <id> --topic "Why index funds win" --watch
npx tsx cli/faceless.ts videos
npx tsx cli/faceless.ts posts --status needs_approval
npx tsx cli/faceless.ts approve --post <id>
```

Credentials live in `~/.faceless/config.json` (mode 600), or set `FACELESS_API_KEY`.

---

## Walkthrough: niche → published short

1. `/signup` (or log in as the demo user).
2. **New channel** → pick *Money & Wealth* → name it → keep the luxury style, bold-yellow captions, Aria's voice → **Create channel**.
3. On the channel page, set a schedule: Mon/Wed/Fri at 15:00 and 20:00 in your timezone, platforms YouTube + Instagram, approval **on**.
4. Dashboard → **Generate video** → leave the topic blank (a niche topic is picked) → watch the six stages.
5. The video page opens with the finished MP4. Play it: voice, word-highlighted captions, cross-faded B-roll, ducked music.
6. **Studio** → switch captions to *Neon Pop*, change the accent colour, raise the music to 22%, add *Vignette* → **Apply & re-render** → new version appears in history.
7. **Publish** → select YouTube + Instagram → **Add 2 posts to queue**.
8. **Queue** → approve both (or edit a caption first). "Post now" publishes immediately through the demo publisher; otherwise `npm run worker` publishes at the slot.
9. **Calendar** shows the slots, **Analytics** accumulates views, **Library** keeps every MP4.

---

## Verification

```bash
npm run smoke
```

Creates a throwaway tenant, runs the whole pipeline, and asserts with `ffprobe`: H.264, 1080×1920, 30 fps, AAC stereo at 48 kHz, 10–90s, >200 KB, non-silent audio, script with hook + beats. Prints `PASS 15/15` and exits non-zero otherwise.

```bash
npm run lint      # tsc --noEmit
npm run build     # production build
```

---

## Known limits

- **Single-process dev server** does renders inline (`void runGeneration`). For production put the pipeline behind BullMQ/SQS + the worker; the job table already models `queued/running/done/failed` with stage progress.
- **Instagram/Threads** need a public HTTPS URL for the video (Meta fetches it). Local files work everywhere else.
- **TikTok direct post** requires an approved app and a content-posting scope; without it the adapter reports the exact API error and the post stays `failed` for a retry.
- **Publishing adapters are written against current API docs but have not been exercised against live accounts** in this build (no credentials). Treat first connect as integration work: check scopes, quota and token refresh.
- **Reddit** blocks datacenter IPs on the public JSON endpoint; a free OAuth app (`REDDIT_CLIENT_ID`/`SECRET`) makes it reliable.
- **Captions** use bundled DejaVu/Liberation fonts. Upload a custom font for Studio tier is a UI stub, not implemented.
- **Credit accounting** is intentionally simple (charge up-front, refund on failure); there is no hourly rate limiting.
- Renders are CPU-bound: roughly 2× realtime on 4 cores; a 5-minute map documentary takes 12–20 minutes because every frame is drawn in Pillow.
- **Long-form documentaries are authored chapter sets**, not generated prose. Adding a series means adding a chapter set (title, narration, camera scene) in `src/lib/longform.ts`; the pipeline does the timing, voice and render automatically.

---

## License / attribution

Application code: use it as you like. Bundled B-roll plates and music are generated by `scripts/gen_assets.py`, so they are original CC0 works. Fonts are DejaVu/Liberation (permissive). Stock footage, if you enable Pexels/Pixabay, follows those providers' licenses — keep their attribution fields (the adapter records `credit` per image).
