// ── Recordings: where they are, and when they were made (juju35/ha-camera#151) ───────────────
// A camera's recordings, read from Home Assistant's media browser: a folder of files (`media-source://…`, or a path in
// a media folder), a folder per day in it. The days and the hours are read from the names, whatever the integration
// that writes them; `day_format` and `file_format` say how when they are not guessed right. Tapo Cameras (ha-tapo)
// and Reolink list their own recordings: found by themselves.

export const DB_REC_BROWSE_MAX = 60; // folders looked into to find the days
export const DB_REC_DEPTH = 4;
const DB_REC_TAPO = 'media-source://tapo_cameras';
const DB_REC_REOLINK = 'media-source://reolink';
const DB_REC_REOLINK_CAM = /^media-source:\/\/reolink\/CAM\|([^|]+)\|(\d+)$/;
const DB_REC_REOLINK_RES = /^media-source:\/\/reolink\/RES\|/;
const DB_REC_REOLINK_EVE = /^media-source:\/\/reolink\/EVE\|/;
const DB_REC_REOLINK_SWAP = { sub: 'main', main: 'sub', autotrack_sub: 'autotrack_main', autotrack_main: 'autotrack_sub' };
const DB_REC_TRIGGER_ORDER = ['alert', 'person', 'package', 'vehicle', 'animal'];
const DB_REC_TRIGGER_MAP = [
  [/^(intrusion|crossline|linger|taken|forgotten)$/, 'alert'],
  [/^(person|people|faces?|visitors?)$/, 'person'],
  [/^packages?$/, 'package'],
  [/^(vehicles?|cars?|bicycles?|motorcycles?)$/, 'vehicle'],
  [/^(pets?|animals?|dogs?|cats?)$/, 'animal'],
];
export const DB_REC_TRIGGER_ICONS = {
  alert: 'mdi:shield-alert-outline',
  person: 'mdi:walk',
  vehicle: 'mdi:car',
  animal: 'mdi:paw',
  package: 'mdi:package-variant-closed',
};

export function dbRecTriggers(title) {
  const m = /\d{1,2}:\d{2}:\d{2}\s+\d+:\d{2}:\d{2}\s+(.+)$/.exec(String(title || ''));
  if (!m) return [];
  const found = new Set();
  for (const word of m[1].toLowerCase().match(/[a-z]+/g) || []) {
    const hit = DB_REC_TRIGGER_MAP.find(([re]) => re.test(word));
    if (hit) found.add(hit[1]);
  }
  return DB_REC_TRIGGER_ORDER.filter((k) => found.has(k));
}

export function dbRecAltQuality(id) {
  const m = /^(media-source:\/\/reolink\/FILE\|[^|]+\|[^|]+\|)([^|]+)(\|.+)$/.exec(String(id || ''));
  if (!m || !DB_REC_REOLINK_SWAP[m[2]]) return null;
  return `${m[1]}${DB_REC_REOLINK_SWAP[m[2]]}${m[3]}`;
}

export function dbRecIsHls(url, mime) {
  return /mpegurl/i.test(mime || '') || /\.m3u8(?:$|\?)/i.test(url || '');
}
const dbRecPad = (n) => String(n).padStart(2, '0');
const dbRecDay = (y, m, d) => {
  const date = new Date(Number(y), Number(m) - 1, Number(d));
  return date.getMonth() === Number(m) - 1 && date.getDate() === Number(d) ? `${y}-${dbRecPad(m)}-${dbRecPad(d)}` : null;
};

// "YYYY-MM-DD", "HH-mm-ss_HH-mm-ss"… to what each number is. MM is a month, or the minutes right after the hours.
export function dbRecFormat(format) {
  const parts = [];
  const source = String(format)
    .split(/(YYYY|HH|MM|mm|DD|SS|ss)/)
    .map((p) => {
      if (!/^(YYYY|HH|MM|mm|DD|SS|ss)$/.test(p)) return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      parts.push(p === 'mm' || (p === 'MM' && parts.at(-1) === 'h') ? 'min' : { YYYY: 'y', MM: 'm', DD: 'd', HH: 'h', SS: 's', ss: 's' }[p]);
      return p === 'YYYY' ? '(\\d{4})' : '(\\d{1,2})';
    })
    .join('');
  const re = new RegExp(source);
  return (name) => {
    const hit = re.exec(name);
    return hit && parts.map((k, i) => [k, Number(hit[i + 1])]);
  };
}

// The day a name says ("2026-12-23", "20261223", "23.12.2026"), as "2026-12-23"; null without one.
export function dbRecDayOf(name, format) {
  if (format) {
    const f = Object.fromEntries(dbRecFormat(format)(name) || []);
    return f.y && f.m && f.d ? dbRecDay(f.y, f.m, f.d) : null;
  }
  let hit = /(?:^|\D)(20\d\d)([-_./ ]?)(\d\d?)\2(\d\d?)(?=\D|$)/.exec(name) || /(?:^|\D)(20\d\d)()(\d\d)(\d\d)/.exec(name);
  if (hit) return dbRecDay(hit[1], hit[3], hit[4]);
  hit = /(?:^|\D)(\d\d?)([-_./])(\d\d?)\2(20\d\d)(?=\D|$)/.exec(name);
  return hit ? dbRecDay(hit[4], hit[3], hit[1]) : null;
}

const dbRecSeconds = (h, m, s) => (h < 24 && m < 60 && s < 60 ? h * 3600 + m * 60 + s : null);

// When a file starts and ends, in seconds of its day ({ start, end }, `end` null when the name does not say); null for
// a name without an hour. A recording that goes past midnight ends after 86400.
export function dbRecTimes(name, format) {
  const base = name.replace(/\.\w{2,4}$/, '');
  let start = null;
  let end = null;
  if (format) {
    const all = dbRecFormat(format.replace(/\.\w{2,4}$/, ''))(base) || [];
    const times = [];
    for (const [k, v] of all) {
      if (k === 'h') times.push({ h: v, min: 0, s: 0 });
      else if (times.length && (k === 'min' || k === 's')) times.at(-1)[k] = v;
    }
    [start = null, end = null] = times.map((t) => dbRecSeconds(t.h, t.min, t.s));
  } else {
    // Epoch seconds: "1766484000-1766484060"
    const epochs = [...base.matchAll(/(?:^|\D)(1[5-9]\d{8}|2\d{9})(?=\D|$)/g)].map((m) => Number(m[1]));
    if (epochs.length) {
      const d = new Date(epochs[0] * 1000);
      start = dbRecSeconds(d.getHours(), d.getMinutes(), d.getSeconds());
      return { start, end: epochs[1] > epochs[0] ? start + epochs[1] - epochs[0] : null };
    }
    // The date first: its numbers are no hour
    const rest = base.replace(/(^|\D)20\d\d([-_./ ]?)\d\d?\2\d\d?(?=\D|$)/g, '$1 ').replace(/(^|\D)20\d{6}/g, '$1 ').replace(/(^|\D)\d\d?([-_./])\d\d?\220\d\d(?=\D|$)/g, '$1 ');
    const times = [...rest.matchAll(/(?:^|\D)(\d\d)[-_:.h ]?(\d\d)[-_:.m ]?(\d\d)(?=\D|$)/g)].map((m) => dbRecSeconds(+m[1], +m[2], +m[3])).filter((v) => v !== null);
    if (!times.length) {
      const hit = /(?:^|\D)(\d\d)[-_:.h](\d\d)(?=\D|$)/.exec(rest);
      if (hit) times.push(dbRecSeconds(+hit[1], +hit[2], 0));
    }
    [start = null, end = null] = times;
    // A length after the hour: "12:05:10 0:00:21" or Reolink "12:05:10 0:00:21 Person Motion"
    const length = end === null && /\s(\d):(\d\d):(\d\d)(?=\D|$)/.exec(base);
    if (start !== null && length) end = start + dbRecSeconds(+length[1], +length[2], +length[3]);
  }
  if (start === null) return null;
  if (end !== null && end < start) end += 86400;
  return { start, end: end === start ? null : end };
}

// A folder as `media-source://` wants it: as it is, or from a path (/media/tapo/living_room, local/tapo/living_room).
export function dbRecPath(path) {
  const p = String(path || '').trim().replace(/\/+$/, '');
  if (!p || p.startsWith('media-source:/')) return p;
  const rest = p.replace(/^\/?media(\/|$)/, '').replace(/^\/+/, '');
  return `media-source://media_source/${/^local(\/|$)/.test(rest) ? rest : `local/${rest}`}`;
}

// What `recordings` says of a camera: a folder, or { path, day_format, file_format }; null for none.
export function dbRecConf(raw) {
  if (!raw) return null;
  const conf = typeof raw === 'string' ? { path: raw } : raw;
  const path = dbRecPath(conf.path);
  return path ? { path, dayFormat: conf.day_format || '', fileFormat: conf.file_format || '' } : null;
}

// Tapo Cameras (ha-tapo): the folder of a camera entity's own SD card, its config entry's in that media source.
export function dbRecTapo(hass, entity) {
  const reg = hass?.entities?.[entity];
  if (reg?.platform !== 'tapo_cameras') return null;
  const device = hass.devices?.[reg.device_id];
  const entry = device?.primary_config_entry || device?.config_entries?.[0];
  return entry ? { path: `${DB_REC_TAPO}/${entry}`, dayFormat: '', fileFormat: '', found: true } : null;
}

function dbRecLens(hass, entity) {
  const tk = hass?.entities?.[entity]?.translation_key || '';
  const m = /_lens_(\d+)(?:_|$)/.exec(tk) || /_lens_(\d+)(?:_|$)/.exec(entity || '');
  return m ? Number(m[1]) : null;
}

// Reolink: a camera's own recordings on its SD card, Home Hub or NVR, under media-source://reolink.
export function dbRecReolink(hass, entity) {
  const reg = hass?.entities?.[entity];
  if (reg?.platform !== 'reolink') return null;
  const device = hass.devices?.[reg.device_id];
  const entry = device?.primary_config_entry || device?.config_entries?.[0];
  if (!entry) return null;
  const lens = dbRecLens(hass, entity);
  return {
    path: `${DB_REC_REOLINK}/CAM|${entry}|${lens ?? 0}`,
    dayFormat: '',
    fileFormat: '',
    found: 'reolink',
    reolink: { entry, device: reg.device_id, parent: device?.parent_device_id || null, lens },
  };
}

export function dbRecAuto(hass, entity) {
  return dbRecTapo(hass, entity) || dbRecReolink(hass, entity);
}

// Tapo Cameras copies a recording from the camera when it is asked for, and answers once it is whole: 25 s or so for
// 1:40. A player may give up on an address silent for that long (Safari): it is only given one that answers at once.
export const dbRecCopied = (id) => String(id).startsWith(`${DB_REC_TAPO}/`);
export async function dbRecReady(url, signal) {
  for (let left = 2; ; left--) {
    let status = 0;
    try {
      const res = await fetch(url, { headers: { Range: 'bytes=0-1' }, signal });
      status = res.status;
      res.body?.cancel().catch(() => {});
      if (res.ok) return;
    } catch (err) {
      if (signal?.aborted) throw err;
    }
    // Cut by the time limit of the browser or of a reverse proxy: the copy goes on meanwhile, asked for again
    if (!left || (status && status !== 504)) throw new Error(`HTTP ${status}`);
  }
}

// The same recording as a playlist that grows while it is copied (ha-tapo 1.8.0), to be played without waiting for the
// whole; its file when it was copied already.
export const dbRecLiveId = (id) => `${id}.m3u8`;
const DB_REC_AHEAD = 4; // seconds of it past the moment to play
const DB_REC_STUCK_MS = 60000; // without anything more from the camera

// Seconds of the recording a playlist has; Infinity once it is whole.
export function dbRecReach(playlist) {
  if (playlist.includes('#EXT-X-ENDLIST')) return Infinity;
  return [...playlist.matchAll(/#EXTINF:([\d.]+)/g)].reduce((sum, m) => sum + Number(m[1]), 0);
}

// Whether the browser plays that address by itself, else Home Assistant's player does. A playlist that grows (`live`) is
// left to Safari alone: Chrome plays one too, but can't seek in it and ends it too early.
export const dbRecNative = (video, hls, live) => !hls || (!!video.canPlayType?.('application/vnd.apple.mpegurl') && (!live || typeof video.webkitSetPresentationMode === 'function'));

// The speed is the one chosen: hls.js plays faster to catch up with a playlist that grows, which `dbRecKeepRate` prevents.
const dbRecRateOf = () => Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate');
export const dbRecRate = (video, speed) => dbRecRateOf().set.call(video, speed);
export const dbRecKeepRate = (video) => Object.defineProperty(video, 'playbackRate', { ...dbRecRateOf(), set() {} });

// Waits until that playlist has the moment `offset`; fails when it can't be played that way.
export async function dbRecLive(url, offset, signal) {
  let reach = 0;
  for (let since = Date.now(); Date.now() - since < DB_REC_STUCK_MS; ) {
    const res = await fetch(url, { signal, cache: 'no-store' });
    if (res.ok) {
      const now = dbRecReach(await res.text());
      if (now >= offset + DB_REC_AHEAD) return;
      if (now > reach) since = Date.now();
      reach = now;
    } else if (res.status !== 504) throw new Error(`HTTP ${res.status}`);
    await new Promise((done) => setTimeout(done, 700));
    signal?.throwIfAborted();
  }
  throw new Error('no answer');
}

// The cameras Tapo Cameras lists (those with an SD card), asked once per page, and again after a while without any (a
// version that has no recordings, Home Assistant still starting). The cameras themselves are not asked anything.
let dbRecTapoList = null;
let dbRecTapoAt = 0;
export function dbRecTapoLoad(hass, done) {
  if (dbRecTapoList?.size || Date.now() - dbRecTapoAt < 300000) return;
  dbRecTapoAt = Date.now();
  dbRecBrowse(hass, DB_REC_TAPO)
    .then((node) => {
      dbRecTapoList = new Set((node.children || []).map((c) => c.media_content_id));
      if (dbRecTapoList.size) done();
    })
    .catch(() => {});
}

// The cameras Reolink lists (those with replay and storage), asked once per page or again after a while without any.
let dbRecReolinkList = null;
let dbRecReolinkAt = 0;
export function dbRecReolinkLoad(hass, done) {
  if (dbRecReolinkList?.length || Date.now() - dbRecReolinkAt < 300000) return;
  dbRecReolinkAt = Date.now();
  dbRecBrowse(hass, DB_REC_REOLINK)
    .then((node) => {
      dbRecReolinkList = (node.children || [])
        .map((c) => {
          const hit = DB_REC_REOLINK_CAM.exec(c.media_content_id || '');
          if (!hit) return null;
          const thumb = /^\/api\/camera_proxy\/(camera\.[^?]+)$/.exec(c.thumbnail || '')?.[1] || '';
          const reg = thumb ? hass.entities?.[thumb] : null;
          const device = reg?.device_id || null;
          const parent = device ? hass.devices?.[device]?.parent_device_id || null : null;
          return { id: c.media_content_id, entry: hit[1], ch: Number(hit[2]), device, parent, lens: thumb ? dbRecLens(hass, thumb) : null };
        })
        .filter(Boolean);
      if (dbRecReolinkList.length) done();
    })
    .catch(() => {});
}

function dbRecReolinkPath(info) {
  if (!dbRecReolinkList?.length || !info) return null;
  const byEntry = dbRecReolinkList.filter((item) => item.entry === info.entry);
  if (!byEntry.length) return null;
  const byDev = byEntry.filter((item) => item.device && (item.device === info.device || (info.parent && item.device === info.parent) || (item.parent && (item.parent === info.device || item.parent === info.parent))));
  if (byDev.length === 1) return byDev[0].id;
  if (byDev.length > 1) {
    const match = info.lens !== null ? byDev.find((item) => item.lens === info.lens || item.ch === info.lens) : byDev.find((item) => item.ch === 0);
    return (match || byDev[0]).id;
  }
  if (info.lens !== null) return byEntry.find((item) => item.ch === info.lens)?.id || null;
  return byEntry.length === 1 ? byEntry[0].id : null;
}

// The cameras ({ key, name, recordings }) whose recordings can be shown, for db-recordings; `done` is called when the
// ones found by themselves turn out to be there.
export function dbRecSources(hass, cams, done) {
  if (hass?.callWS && cams.some((c) => c.recordings?.found === true)) dbRecTapoLoad(hass, done);
  if (hass?.callWS && cams.some((c) => c.recordings?.found === 'reolink')) dbRecReolinkLoad(hass, done);
  return cams
    .map((c) => {
      if (!c.recordings) return null;
      const path = !c.recordings.found
        ? c.recordings.path
        : c.recordings.found === 'reolink'
          ? dbRecReolinkPath(c.recordings.reolink)
          : dbRecTapoList?.has(c.recordings.path)
            ? c.recordings.path
            : null;
      return path ? { c, path } : null;
    })
    .filter(Boolean)
    // Two lenses of one camera sharing one SD card or replay channel appear once
    .filter((item, i, all) => !item.c.recordings.found || all.findIndex((o) => o.path === item.path) === i)
    .map(({ c, path }) => ({ key: c.key, title: c.name, path, dayFormat: c.recordings.dayFormat, fileFormat: c.recordings.fileFormat, ...(c.storage ? { storage: c.storage } : {}) }));
}

export const dbRecBrowse = (hass, id) => hass.callWS({ type: 'media_source/browse_media', media_content_id: id });
const dbRecIsFolder = (node) => !!node.can_expand;
const dbRecIsVideo = (node) => !!node.can_play && !dbRecIsImage(node);
const dbRecIsImage = (node) => node.media_class === 'image' || /^image/.test(node.media_content_type || '');

// Reolink lists multiple playback streams under CAM| (sub, main, autotrack_*): pick one, preferring sub (H.264).
function dbRecReolinkRes(children) {
  const res = children.filter((c) => dbRecIsFolder(c) && DB_REC_REOLINK_RES.test(c.media_content_id || ''));
  if (!res.length) return null;
  return res.find((c) => c.media_content_id.endsWith('|sub')) || res.find((c) => c.media_content_id.endsWith('|main')) || res[0];
}

// The days of a camera, the latest first: [{ day, folders, clips }]. `folders` are looked into when the day is shown;
// `clips` are files that say their day themselves, met on the way. Folders of a year, a month and a day work too, and
// so do folders in between that say nothing ("videos").
export async function dbRecDays(hass, conf) {
  const days = new Map();
  const at = (day) => {
    if (!days.has(day)) days.set(day, { day, folders: [], clips: [] });
    return days.get(day);
  };
  let budget = DB_REC_BROWSE_MAX;
  let level = [{ id: conf.path, y: '', m: '' }];
  for (let depth = 0; depth < DB_REC_DEPTH && level.length && budget > 0; depth++) {
    const asked = level.slice(0, budget);
    budget -= asked.length;
    const nodes = await Promise.all(
      asked.map((f) =>
        dbRecBrowse(hass, f.id).catch((err) => {
          if (!depth) throw err; // the camera's own folder: said to the user
          return { children: [] };
        }),
      ),
    );
    const next = [];
    nodes.forEach((node, i) => {
      const { y, m } = asked[i];
      const children = node.children || [];
      const res = dbRecReolinkRes(children);
      if (res) {
        next.push({ id: res.media_content_id, y, m });
        return;
      }
      for (const child of children) {
        const name = child.title || '';
        const n = /^\d{1,4}$/.test(name) ? Number(name) : null;
        if (!dbRecIsFolder(child)) {
          const day = dbRecDayOf(name, null) || (conf.fileFormat && dbRecDayOf(name, conf.fileFormat));
          if (day) at(day).clips.push(child);
          continue;
        }
        const day = dbRecDayOf(name, conf.dayFormat) || (y && m && n && n < 32 ? dbRecDay(y, m, n) : null);
        if (day) at(day).folders.push(child.media_content_id);
        else if (y && !m && n && n < 13) next.push({ id: child.media_content_id, y, m: n });
        else if (n > 1999 && n < 2100) next.push({ id: child.media_content_id, y: n, m: '' });
        else next.push({ id: child.media_content_id, y, m });
      }
    });
    // The latest first, when there are too many to look into
    level = next.sort((a, b) => b.y - a.y || b.m - a.m);
  }
  return [...days.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
}

// The recordings of one of those days, in order: [{ id, day, start, end, image }], `image` the picture saved with it.
export async function dbRecClips(hass, conf, day) {
  const files = [...day.clips];
  let folders = day.folders;
  for (let depth = 0; depth < 3 && folders.length; depth++) {
    const nodes = await Promise.all(folders.slice(0, 48).map((id) => dbRecBrowse(hass, id)));
    const children = nodes.flatMap((n) => n.children || []);
    files.push(...children.filter((c) => !dbRecIsFolder(c)));
    folders = children.filter((c) => dbRecIsFolder(c) && !DB_REC_REOLINK_EVE.test(c.media_content_id || '')).map((c) => c.media_content_id);
  }
  const timed = files.map((f) => ({ f, t: dbRecTimes(f.title || '', conf.fileFormat) })).filter((x) => x.t);
  const images = new Map(timed.filter((x) => dbRecIsImage(x.f)).map((x) => [x.t.start, x.f.media_content_id]));
  return timed
    .filter((x) => dbRecIsVideo(x.f))
    .map(({ f, t }) => {
      const triggers = dbRecTriggers(f.title);
      return { id: f.media_content_id, day: day.day, start: t.start, end: t.end, image: images.get(t.start) || null, thumbnail: f.thumbnail || null, ...(triggers.length ? { triggers } : {}) };
    })
    .sort((a, b) => a.start - b.start);
}

// The recording under a moment of the day (seconds), and where in it: the one going on then, else the nearest within
// `slack` seconds (a finger is wider than a short recording), else the next one, else the last.
export function dbRecAt(clips, moment, slack = 0) {
  const end = (c) => c.end ?? c.start + 1;
  const on = clips.findLast((c) => c.start <= moment && moment < end(c));
  if (on) return { clip: on, offset: moment - on.start };
  const gap = (c) => (moment < c.start ? c.start - moment : moment - end(c));
  const near = clips.filter((c) => gap(c) <= slack).sort((a, b) => gap(a) - gap(b))[0];
  const clip = near || clips.find((c) => c.start > moment) || clips.at(-1);
  return clip ? { clip, offset: 0 } : null;
}

// How full the storage of a Reolink camera is, a sensor of its device: looked for once per registry.
const dbRecStored = new WeakMap();
export function dbRecStorage(hass, entity) {
  const reg = hass?.entities;
  const device = reg?.[entity]?.device_id;
  if (!device) return null;
  const kept = dbRecStored.get(reg) || dbRecStored.set(reg, new Map()).get(reg);
  if (!kept.has(device)) {
    const own = Object.values(reg).filter((e) => e.device_id === device && e.entity_id.startsWith('sensor.'));
    const is = (key) => own.find((e) => e.entity_id.endsWith(`_${key}`) || e.translation_key === key)?.entity_id;
    kept.set(device, is('sd_storage') || is('hdd_storage') || null);
  }
  return kept.get(device);
}

// The player of the streamed recordings ships with Home Assistant's picture cards, loaded on demand: building one loads it.
export async function dbRecPlayer(entity) {
  const helpers = await window.loadCardHelpers?.();
  if (!helpers) return;
  helpers.createCardElement({ type: 'picture-entity', entity, camera_view: 'live' });
  await Promise.race([customElements.whenDefined('ha-hls-player'), new Promise((r) => setTimeout(r, 15000))]);
}

// The address of a picture behind Home Assistant's sign-in, signed for <img> and <video>.
const dbRecSignedCache = new Map();
export async function dbRecSigned(hass, path) {
  const hit = dbRecSignedCache.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { path: signed } = await hass.callWS({ type: 'auth/sign_path', path, expires: 3600 });
  const url = hass.hassUrl ? hass.hassUrl(signed) : signed;
  // A long session asks for many thumbnails: the expired paths go first, then the oldest
  if (dbRecSignedCache.size >= 500) {
    const now = Date.now();
    for (const [k, v] of dbRecSignedCache) if (v.until <= now) dbRecSignedCache.delete(k);
    while (dbRecSignedCache.size >= 500) dbRecSignedCache.delete(dbRecSignedCache.keys().next().value);
  }
  dbRecSignedCache.set(path, { url, until: Date.now() + 50 * 60000 });
  return url;
}
