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

// Folders are named after the day a recording starts: one that goes past midnight is in the day before the ring's, one set
// off by a ring just before midnight in the day after. The days to look in, with the ring's time counted in each.
export const DB_DAY = 86400;
export const DB_LONGEST = 3600;
export const shiftDay = (day, by) => new Date(Date.parse(`${day}T12:00:00Z`) + by * DB_DAY * 1000).toISOString().slice(0, 10);
export const dbRingPlaces = (hass, ms) => {
  const { day, at } = dbMoment(hass, ms);
  const places = [{ day, at }];
  if (at < DB_LONGEST) places.push({ day: shiftDay(day, -1), at: at + DB_DAY });
  if (at + DB_RING_LATE >= DB_DAY) places.push({ day: shiftDay(day, 1), at: at - DB_DAY });
  return places;
};

/**
 * What the recordings read so far (`days`: Map of a day to its clips) say of a ring: { clip, offset } its recording and
 * where to start in it, "none" when that day was filmed and not the ring, null when nothing can be said (the day is not
 * there any more, or the ring is so recent that its recording may still be on its way).
 */
export const dbRingClip = (hass, days, ms, now = Date.now()) => {
  const places = dbRingPlaces(hass, ms);
  const all = places.flatMap(({ day, at }) => (days?.get(day) ?? []).map((clip) => ({ clip, after: at - clip.start, left: (clip.end ?? clip.start + 60) - at })));
  // The one going on when it rang, the last started; else the first one the ring set off
  const on = all.filter((c) => c.after >= 0 && c.left > 0).sort((a, b) => a.after - b.after)[0];
  const next = all.filter((c) => c.after < 0 && c.after >= -DB_RING_LATE).sort((a, b) => b.after - a.after)[0];
  const hit = on ?? next;
  if (hit) return { clip: hit.clip, offset: Math.max(0, hit.after - DB_RING_BEFORE) };
  return days?.get(places[0].day)?.length && now - ms > DB_RING_SOON_MS ? "none" : null;
};

// The recordings of the days of these rings: a Map of each day to its clips.
export const dbRingDays = async (hass, source, rings) => {
  const wanted = new Set(rings.flatMap((ms) => dbRingPlaces(hass, ms).map((p) => p.day)));
  const days = (await dbRecDays(hass, source)).filter((d) => wanted.has(d.day));
  return new Map(await Promise.all(days.map(async (d) => [d.day, await dbRecClips(hass, source, d)])));
};
