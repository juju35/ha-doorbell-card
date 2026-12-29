// ---------------------------------------------------------------------------
// HD and SD streams of a doorbell's camera
// ---------------------------------------------------------------------------
import { domainOf, slugsKey } from "./helpers.js";

// Other pictures of the same device, never its HD or SD stream.
export const DB_OTHER_STREAM_RE = /snapshot|insecure/;
// Reolink's balanced stream, by its key alone: in an entity id, ext may be the outside (extérieur)
const DB_EXT_KEY_RE = /(^|_)ext(_|$)/;
// The lens of a dual lens camera a stream belongs to: HD and SD are looked for within one
const DB_LENS_RE = /package|telephoto|autotrack|(?<=lens_)[1-9]/;
export const DB_HD_RE = /(^|_)(main|clear|hd|high)(_|$)/;
// In this order: Reolink's Fluent, Tapo's SD, then UniFi Protect's medium and low resolutions.
export const DB_SD_RES = [/(^|_)(sub|fluent|sd)(_|$)/, /(^|_)medium(_|$)/, /(^|_)low(_|$)/];

/**
 * How a camera switches between HD and SD: { hd, sd } two cameras of its device, this one being either (Reolink clear
 * and fluent, UniFi Protect's resolutions, Tapo's HD and SD streams), or { select } the device's own quality select
 * (options hd and sd); null when it cannot. Read once per registry.
 */
export const _streams = new WeakMap();
export const cameraStreams = (hass, id) => {
  const reg = hass?.entities;
  const device = reg?.[id]?.device_id;
  if (!device) return null;
  const seen = _streams.get(reg) ?? _streams.set(reg, new Map()).get(reg);
  if (seen.has(id)) return seen.get(id);
  const list = Object.values(reg).filter((e) => e.device_id === device && !e.hidden && !e.disabled_by);
  const key = (e) => slugsKey(e, hass.devices?.[device]).split(" ");
  const has = (re) => (e) => key(e).some((k) => re.test(k));
  const lens = (e) => DB_LENS_RE.exec(key(e).join(" "))?.[0];
  const cameras = list.filter((e) => domainOf(e.entity_id) === "camera" && !has(DB_OTHER_STREAM_RE)(e) && !DB_EXT_KEY_RE.test(e.translation_key || "") && lens(e) === lens(reg[id]));
  const hd = cameras.find(has(DB_HD_RE))?.entity_id;
  const sd = DB_SD_RES.map((re) => cameras.find(has(re))?.entity_id).find(Boolean);
  const select = list.find((e) => {
    const options = (hass.states?.[e.entity_id]?.attributes?.options ?? []).map((o) => String(o).toLowerCase());
    return domainOf(e.entity_id) === "select" && options.includes("hd") && options.includes("sd");
  })?.entity_id;
  const found = hd && sd && hd !== sd && (id === hd || id === sd) ? { hd, sd } : select ? { select } : null;
  // A select has no options before its state is there: looked for again
  if (found || list.every((e) => domainOf(e.entity_id) !== "select" || hass.states?.[e.entity_id])) seen.set(id, found);
  return found;
};
