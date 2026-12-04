"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Check, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { Badge, Button, Card, Input, Label, Modal, Select, Textarea, Toggle, api } from "@/components/ui";
import { CAPTION_STYLES, MUSIC_TRACKS, PLATFORMS, STYLES, VOICES, type StyleKey } from "@/lib/presets";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TZ = [
  "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Europe/London", "Europe/Berlin",
  "Europe/Madrid", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney", "UTC",
];

type Channel = {
  id: string;
  name: string;
  handle: string | null;
  nichePrompt: string;
  stylePreset: string;
  voiceId: string;
  language: string;
  captionStyle: string;
  musicTrack: string;
  targetSeconds: number;
  platforms: string;
};

type Schedule = {
  id: string;
  daysOfWeek: string;
  timesUtc: string;
  timezone: string;
  platforms: string;
  requireApproval: boolean;
  active: boolean;
};

export function ChannelAdmin({ channel, schedules }: { channel: Channel; schedules: Schedule[] }) {
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(channel);

  // schedule editor
  const existing = schedules[0];
  const [days, setDays] = useState<number[]>(existing ? existing.daysOfWeek.split(",").map(Number) : [1, 3, 5]);
  const [times, setTimes] = useState<string[]>(existing ? existing.timesUtc.split(",") : ["15:00", "20:00"]);
  const [newTime, setNewTime] = useState("18:00");
  const [tz, setTz] = useState(existing?.timezone || "America/New_York");
  const [platforms, setPlatforms] = useState<string[]>((existing?.platforms || channel.platforms || "youtube").split(","));
  const [approval, setApproval] = useState(existing?.requireApproval ?? true);
  const [schedBusy, setSchedBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const saveChannel = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/channels/${channel.id}`, { method: "PATCH", body: JSON.stringify(form) });
      setEdit(false);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveSchedule = async () => {
    setSchedBusy(true);
    setError(null);
    try {
      if (existing) {
        await api(`/api/schedules/${existing.id}`, {
          method: "PATCH",
          body: JSON.stringify({ daysOfWeek: days, times, timezone: tz, platforms, requireApproval: approval }),
        });
      } else {
        await api("/api/schedules", {
          method: "POST",
          body: JSON.stringify({ channelId: channel.id, daysOfWeek: days, times, timezone: tz, platforms, requireApproval: approval }),
        });
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2200);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSchedBusy(false);
    }
  };

  const removeChannel = async () => {
    if (!confirm("Delete this channel and all its videos?")) return;
    await api(`/api/channels/${channel.id}`, { method: "DELETE" });
    router.push("/app/channels");
    router.refresh();
  };

  const style = STYLES[form.stylePreset as StyleKey] || STYLES.cinematic;

  return (
    <>
      <Card className="mb-6 overflow-hidden">
        <div className="flex items-stretch">
          <div className="w-2 shrink-0" style={{ background: style.swatch }} />
          <div className="flex-1 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-[20px] font-semibold tracking-tight">{channel.name}</h1>
                  {channel.handle && <span className="text-[12px] text-white/35">{channel.handle}</span>}
                </div>
                <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-white/40">{channel.nichePrompt}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Badge>{STYLES[channel.stylePreset as StyleKey]?.name}</Badge>
                  <Badge>{VOICES.find((v) => v.id === channel.voiceId)?.name || channel.voiceId}</Badge>
                  <Badge>{CAPTION_STYLES.find((c) => c.key === channel.captionStyle)?.name}</Badge>
                  <Badge>{channel.targetSeconds}s</Badge>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setEdit(true)}>
                  <Pencil size={13} /> Edit
                </Button>
                <Button variant="ghost" size="sm" onClick={removeChannel}>
                  <Trash2 size={13} />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </Card>

      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-[14px] font-medium">
              <CalendarClock size={14} className="text-white/40" /> Posting schedule
            </h2>
            <p className="text-[11.5px] text-white/35">Approved videos are published at the next open slot in this timezone.</p>
          </div>
          {existing && <Badge tone="info">{existing.timesUtc.split(",").length * days.length} slots / week</Badge>}
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <Label>Days</Label>
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((d, i) => {
                const on = days.includes(i);
                return (
                  <button
                    key={d}
                    onClick={() => setDays(on ? days.filter((x) => x !== i) : [...days, i])}
                    className={`h-8 w-11 rounded-lg border text-[11.5px] transition ${
                      on ? "border-[#c8f751]/40 bg-[#c8f751]/10 text-[#d8ff72]" : "border-white/10 text-white/40 hover:border-white/25"
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>

            <Label>Times (24h)</Label>
            <div className="flex flex-wrap items-center gap-1.5">
              {times.map((t) => (
                <span key={t} className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[11.5px] text-white/70">
                  {t === "12:00" ? "noon" : t}
                  <button onClick={() => setTimes(times.filter((x) => x !== t))} className="text-white/30 hover:text-white">
                    <X size={10} />
                  </button>
                </span>
              ))}
              <input
                type="time"
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
                className="h-8 rounded-lg border border-white/10 bg-[#0a0c11] px-2 text-[11.5px] text-white/70"
              />
              <button
                onClick={() => {
                  if (!times.includes(newTime)) setTimes([...times, newTime].sort());
                }}
                className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-white/50 hover:border-white/25 hover:text-white"
              >
                <Plus size={13} />
              </button>
            </div>

            <Label>Timezone</Label>
            <Select value={tz} onChange={(e) => setTz(e.target.value)}>
              {TZ.map((z) => (
                <option key={z} value={z}>{z.replace("_", " ")}</option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Platforms</Label>
            <div className="flex flex-wrap gap-1.5">
              {PLATFORMS.map((p) => {
                const on = platforms.includes(p.key);
                return (
                  <button
                    key={p.key}
                    onClick={() => setPlatforms(on ? platforms.filter((x) => x !== p.key) : [...platforms, p.key])}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] transition ${
                      on ? "border-[#c8f751]/40 bg-[#c8f751]/10 text-[#d8ff72]" : "border-white/10 text-white/45 hover:border-white/25"
                    }`}
                  >
                    {on && <Check size={10} />}
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: p.color }} />
                    {p.name}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2.5">
              <div>
                <div className="text-[12px] text-white/75">Require approval</div>
                <div className="text-[10.5px] text-white/35">Posts wait in the queue until you approve them.</div>
              </div>
              <Toggle checked={approval} onChange={setApproval} />
            </div>
            <Button className="mt-4 w-full" onClick={saveSchedule} disabled={schedBusy || !days.length || !times.length}>
              {schedBusy ? <Loader2 size={14} className="animate-spin" /> : saved ? <Check size={14} /> : null}
              {saved ? "Saved" : existing ? "Update schedule" : "Create schedule"}
            </Button>
          </div>
        </div>
        {error && <div className="mt-3 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">{error}</div>}
      </Card>

      <Modal open={edit} onClose={() => setEdit(false)} title="Edit channel" width="max-w-2xl">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <Label>Handle</Label>
              <Input value={form.handle || ""} onChange={(e) => setForm({ ...form, handle: e.target.value })} />
            </div>
          </div>
          <div>
            <Label>Scripting angle</Label>
            <Textarea value={form.nichePrompt} onChange={(e) => setForm({ ...form, nichePrompt: e.target.value })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Visual style</Label>
              <Select value={form.stylePreset} onChange={(e) => setForm({ ...form, stylePreset: e.target.value })}>
                {Object.entries(STYLES).map(([k, s]) => (
                  <option key={k} value={k}>{s.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Caption</Label>
              <Select value={form.captionStyle} onChange={(e) => setForm({ ...form, captionStyle: e.target.value })}>
                {CAPTION_STYLES.map((c) => (
                  <option key={c.key} value={c.key}>{c.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Music</Label>
              <Select value={form.musicTrack} onChange={(e) => setForm({ ...form, musicTrack: e.target.value })}>
                {MUSIC_TRACKS.map((m) => (
                  <option key={m.key} value={m.key}>{m.name}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Voice</Label>
              <Select value={form.voiceId} onChange={(e) => setForm({ ...form, voiceId: e.target.value })}>
                {VOICES.map((v) => (
                  <option key={v.id} value={v.id}>{v.name} · {v.lang}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Target seconds</Label>
              <Input
                type="number"
                min={15}
                max={90}
                value={form.targetSeconds}
                onChange={(e) => setForm({ ...form, targetSeconds: Number(e.target.value) })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setEdit(false)}>Cancel</Button>
            <Button onClick={saveChannel} disabled={busy}>
              {busy && <Loader2 size={14} className="animate-spin" />} Save
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
