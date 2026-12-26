// ---------------------------------------------------------------------------
// The recording of a ring
// ---------------------------------------------------------------------------
import { dbRecClips, dbRecDays } from "./recordings-source.js";

// A recording may start a little after the ring that set it off; it is played from a little before the ring.
export const DB_RING_LATE = 20;
export const DB_RING_BEFORE = 5;
export const DB_RING_SOON_MS = 10 * 60 * 1000;
export const DB_CLIPS_REFETCH_MS = 10 * 60 * 1000;

// The day ("2026-12-26") and the second of that day of a moment, by Home Assistant's clock, which names the recordings.
export const dbMoment = (hass, ms) => {
  const opts = { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" };
  let parts;
  try {
    parts = new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: hass?.config?.time_zone }).formatToParts(ms);
  } catch {
    parts = new Intl.DateTimeFormat("en-GB", opts).formatToParts(ms);
  }
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, at: Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second) };
};

/**
 * What the recordings read so far (`days`: Map of a day to its clips) say of a ring: { clip, offset } its recording and
 * where to start in it, "none" when that day was filmed and not the ring, null when nothing can be said (the day is not
 * there any more, or the ring is so recent that its recording may still be on its way).
 */
export const dbRingClip = (hass, days, ms, now = Date.now()) => {
  const { day, at } = dbMoment(hass, ms);
  const clips = days?.get(day);
  if (!clips?.length) return null;
  const on = clips.filter((c) => c.start <= at + DB_RING_LATE && at < (c.end ?? c.start + 60));
  const clip = on.at(-1);
  if (clip) return { clip, offset: Math.max(0, at - clip.start - DB_RING_BEFORE) };
  return now - ms > DB_RING_SOON_MS ? "none" : null;
};

// The recordings of the days of these rings: a Map of each day to its clips.
export const dbRingDays = async (hass, source, rings) => {
  const wanted = new Set(rings.map((ms) => dbMoment(hass, ms).day));
  const days = (await dbRecDays(hass, source)).filter((d) => wanted.has(d.day));
  return new Map(await Promise.all(days.map(async (d) => [d.day, await dbRecClips(hass, source, d)])));
};
