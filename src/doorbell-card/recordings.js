// ── db-recordings: a camera's recordings on a timeline (juju35/ha-camera#151) ────────────────
// The day (previous / next, or picked in the list), the player with its own controls (play, position, speed, zoom,
// sound, picture, download, favourite, fullscreen, back to live), the 24 hours of the day with a block per recording,
// and the recordings side by side with their hour. Nothing is asked until it is on the page, and no video is loaded
// before it is chosen. The favourites are kept with the Home Assistant user: the same on every device.
import { dbGoFull } from "./video-zoom.js";
import { esc } from "./helpers.js";
import { dbRecAt, dbRecClips, dbRecCopied, dbRecDays, dbRecReady } from "./recordings-source.js";

export const DB_REC_SPEEDS = [0.5, 1, 1.5, 2, 4];
export const DB_REC_ZOOMS = [1, 1.5, 2, 3, 4];
export const DB_REC_REFRESH_MS = 60000;
const DB_REC_DAY = 86400;
const DB_REC_FAVS = 'doorbell_card_recordings';

export const DB_REC_STYLE = `
  :host { display: block; container-type: inline-size; color: var(--primary-text-color); --a: var(--primary-color, #03a9f4); }
  [hidden], :host([solo]) :is(.bar, .day, .hours, .strip) { display: none !important; }
  button, .act { all: unset; box-sizing: border-box; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  button:focus-visible, a:focus-visible, select:focus-visible { outline: 2px solid var(--a); outline-offset: 1px; }
  button[disabled] { opacity: .35; cursor: default; }
  .bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
  .rnd { display: inline-flex; border-radius: 50%; padding: 3px; color: var(--secondary-text-color); --mdc-icon-size: 22px; }
  .bar select { font: inherit; font-size: 15px; font-weight: 500; color: inherit; background: transparent; border: 0; padding: 4px 2px; max-width: 220px; cursor: pointer; }
  .bar option { color: var(--primary-text-color); background: var(--card-background-color, #fff); }
  .chip { font-size: 13px; padding: 4px 11px; border-radius: 14px; display: inline-flex; gap: 5px; align-items: center; border: 1px solid var(--divider-color); --mdc-icon-size: 15px; }
  .chip.on { background: color-mix(in srgb, var(--a) 16%, transparent); border-color: transparent; color: var(--a); }
  .chip.favs { margin-left: auto; }
  .stage { border-radius: 12px; overflow: hidden; background: #0d0f12; color: #fff; display: flex; flex-direction: column; }
  .screen { position: relative; aspect-ratio: 16 / 9; overflow: hidden; touch-action: pan-y; }
  .screen.zoomed { touch-action: none; cursor: grab; }
  .screen video { width: 100%; height: 100%; display: block; object-fit: contain; }
  .hint, .big { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 16px; box-sizing: border-box; text-align: center;
    font-size: 14px; color: rgba(255,255,255,.75); pointer-events: none; }
  .big { width: 60px; height: 60px; inset: calc(50% - 30px) auto auto calc(50% - 30px); padding: 0; border-radius: 50%; background: rgba(14,16,20,.55); color: #fff; pointer-events: auto; --mdc-icon-size: 34px; }
  .spin { width: 26px; height: 26px; border-radius: 50%; border: 2px solid rgba(255,255,255,.25); border-top-color: #fff; animation: db-rec-spin .8s linear infinite; }
  @keyframes db-rec-spin { to { transform: rotate(360deg); } }
  .when { position: absolute; left: 10px; top: 10px; font-size: 12px; font-weight: 500; padding: 4px 10px; border-radius: 12px; background: rgba(0,0,0,.55); pointer-events: none; font-variant-numeric: tabular-nums; }
  .seek { display: flex; align-items: center; gap: 10px; padding: 8px 12px 0; font-size: 12px; font-variant-numeric: tabular-nums; }
  .seek input { flex: 1; min-width: 0; margin: 0; height: 18px; accent-color: var(--a); cursor: pointer; }
  .ctl { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; padding: 4px 8px 8px; }
  .ctl button, .ctl a { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-width: 36px; height: 36px; padding: 0 7px; border-radius: 18px; color: #fff; font-size: 13px; text-decoration: none;
    --mdc-icon-size: 21px; font-variant-numeric: tabular-nums; }
  .ctl :is(button, a):hover { background: rgba(255,255,255,.12); }
  .ctl .on { color: #fac775; }
  .ctl .gap { flex: 1; }
  .stage:fullscreen { border-radius: 0; } .stage:fullscreen .screen { flex: 1; min-height: 0; aspect-ratio: auto; }
  .day { position: relative; height: 34px; margin-top: 12px; border-radius: 8px; background: var(--secondary-background-color, rgba(127,127,127,.12)); cursor: pointer; overflow: hidden; touch-action: pan-y; }
  .day i { position: absolute; top: 5px; bottom: 5px; min-width: 2px; border-radius: 2px; background: color-mix(in srgb, var(--a) 60%, transparent); }
  .day i.sel { background: var(--a); }
  .day b { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--warning-color, #ffa600); pointer-events: none; }
  .hours { display: flex; justify-content: space-between; font-size: 11px; color: var(--secondary-text-color); margin: 3px 0 10px; font-variant-numeric: tabular-nums; }
  .strip { display: flex; gap: 8px; overflow-x: auto; padding: 2px 2px 8px; scrollbar-width: thin; overscroll-behavior-x: contain; }
  .clip { flex: none; width: 112px; border-radius: 9px; overflow: hidden; background: var(--secondary-background-color, rgba(127,127,127,.12)); }
  .clip .th { position: relative; height: 63px; background: #20232a center / cover; display: grid; place-items: center; color: rgba(255,255,255,.55); --mdc-icon-size: 22px; overflow: hidden; }
  .clip .th video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .clip .th .fv { position: absolute; right: 4px; top: 4px; color: #fac775; --mdc-icon-size: 15px; }
  .clip .tx { display: flex; justify-content: space-between; gap: 4px; padding: 4px 7px 5px; font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .clip .tx span { color: var(--secondary-text-color); overflow: hidden; text-overflow: ellipsis; }
  .clip.sel { outline: 2px solid var(--a); outline-offset: -2px; } .clip.sel .tx b { color: var(--a); }
  .none { padding: 14px 4px; font-size: 14px; color: var(--secondary-text-color); }
  @container (max-width: 420px) { .bar select { max-width: 150px; } .ctl .lbl { display: none; } .ctl { gap: 0; padding: 4px 4px 8px; } .ctl button, .ctl a { min-width: 32px; padding: 0 5px; } }
  @media (prefers-reduced-motion: reduce) { .spin { animation-duration: 3s; } }
`;

// "10:15", "10:15:32" with `seconds`, of a moment of the day in seconds, as the language writes it
export function dbRecClock(lang, s, seconds, hour12) {
  const d = new Date(2000, 0, 1, 0, 0, Math.floor(s) % DB_REC_DAY);
  return d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hour12, ...(seconds ? { second: '2-digit' } : {}) });
}
// "0:42", "12:05", "1:02:05"
export function dbRecLength(s) {
  const v = Math.max(0, Math.round(s || 0));
  const h = Math.floor(v / 3600);
  const m = Math.floor((v % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(v % 60).padStart(2, '0')}`;
}
const dbRecToday = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export class DbRecordings extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.addEventListener('click', (ev) => this._click(ev));
    this._sources = [];
    this._options = {};
    this._urls = new Map();
    this._speed = 1;
    this._zoom = { k: 1, x: 0, y: 0 };
    this._favs = [];
  }

  // sources: [{ key, title, path, dayFormat, fileFormat }], one per camera; options: { autoplay, thumbnails };
  // lang; t: the strings (key, values)
  setup({ sources, options = {}, lang, t }) {
    const sig = JSON.stringify([sources, options, lang]);
    if (sig === this._setup) return;
    this._setup = sig;
    // The strings of the language come after the first drawing: drawn whole again with them
    const again = this._frame && lang !== this._lang;
    this._sources = sources;
    this._options = options;
    this._lang = lang;
    this._t = t;
    if (again) {
      this._stop();
      this._build();
    }
    if (!sources.some((s) => s.key === this._key)) this._pick(sources[0]?.key);
    else if (this._frame) this._draw();
  }

  // One recording alone, played from `offset`: the player without its timeline ({ clip, offset })
  set solo(v) {
    this._solo = v;
    this.toggleAttribute('solo', !!v);
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._start();
  }
  get hass() {
    return this._hass;
  }

  // false while its tab is not shown: the video pauses, nothing is asked
  set active(v) {
    this._off = !v;
    if (v) this._start();
    else this._pause();
  }

  connectedCallback() {
    this._timer ??= setInterval(() => this._refresh(), DB_REC_REFRESH_MS);
    this._start();
  }

  // Moved in the page in one go, the video goes on; gone for good, it is let go
  disconnectedCallback() {
    queueMicrotask(() => {
      if (this.isConnected) return;
      clearInterval(this._timer);
      this._timer = undefined;
      this._io?.disconnect();
      this._io = undefined;
      this._stop();
      this._clip = null;
      this._days = null;
      this._frame = false;
    });
  }

  _source() {
    return this._sources.find((s) => s.key === this._key);
  }

  _pick(key) {
    this._key = key;
    this._stop();
    this._clip = null;
    this._days = null;
    this._day = null;
    this._clips = null;
    this._error = '';
    this._start();
  }

  async _start() {
    if (!this._hass || !this.isConnected || this._off || !this._source()) return;
    if (!this._frame) this._build();
    if (this._days || this._asking) return;
    this._loadFavs();
    if (this._solo) {
      this._days = [];
      this._clips = [this._solo.clip];
      this._show(this._solo.clip, this._solo.offset, true);
      return;
    }
    await this._loadDays();
  }

  async _loadDays(quiet) {
    const source = this._source();
    this._asking = true;
    if (!quiet) this._draw();
    try {
      const days = await dbRecDays(this._hass, source);
      if (source !== this._source()) return;
      this._days = days;
      this._error = '';
      if (!days.some((d) => d.day === this._day)) this._day = days[0]?.day || null;
      await this._loadClips();
    } catch (err) {
      if (source !== this._source()) return;
      this._days ??= [];
      if (!quiet) this._error = String(err?.message || err?.code || err);
    } finally {
      this._asking = false;
      // Another camera chosen meanwhile
      if (source !== this._source()) this._start();
      else this._draw();
    }
  }

  async _loadClips() {
    const source = this._source();
    const day = this._days?.find((d) => d.day === this._day);
    const clips = day ? await dbRecClips(this._hass, source, day) : [];
    if (source !== this._source() || (day && day.day !== this._day)) return;
    this._clips = clips;
    // The latest one, waiting for its play button
    if (!this._clip && clips.length && !this._favsOn) this._show(clips.at(-1), 0, false);
  }

  // Today: asked again now and then while it is looked at
  _refresh() {
    if (this._off || this._solo || this._asking || document.visibilityState === 'hidden' || !this._days || this._favsOn) return;
    if (this._day && this._day !== dbRecToday()) return;
    const box = this.getBoundingClientRect?.();
    if (box && (box.bottom < 0 || box.top > window.innerHeight)) return;
    this._loadDays(true);
  }

  async _goDay(day) {
    this._day = day;
    this._clips = null;
    this._favsOn = false;
    this._stop();
    this._clip = null;
    this._draw();
    try {
      await this._loadClips();
      this._error = '';
    } catch (err) {
      this._error = String(err?.message || err?.code || err);
      this._clips = [];
    }
    this._draw();
  }

  // ── The favourites, in the user's own data ──
  async _loadFavs() {
    if (this._favsAsked) return;
    this._favsAsked = true;
    try {
      const { value } = await this._hass.callWS({ type: 'frontend/get_user_data', key: DB_REC_FAVS });
      this._favs = Array.isArray(value) ? value.filter((f) => f?.id && f.day) : [];
      this._draw();
    } catch (_e) {
      this._favsAsked = false;
    }
  }
  _isFav(clip) {
    return !!clip && this._favs.some((f) => f.id === clip.id);
  }
  _toggleFav() {
    const c = this._clip;
    if (!c) return;
    this._favs = this._isFav(c) ? this._favs.filter((f) => f.id !== c.id) : [...this._favs, { id: c.id, day: c.day, start: c.start, end: c.end, image: c.image, title: c.title || this._source()?.title || '' }];
    this._hass.callWS({ type: 'frontend/set_user_data', key: DB_REC_FAVS, value: this._favs }).catch(() => {});
    this._draw();
  }

  // ── The player ──
  // The address of a media, signed by Home Assistant; asked again after a while
  async _url(id) {
    const hit = this._urls.get(id);
    if (hit && hit.until > Date.now()) return hit.url;
    const { url } = await this._hass.callWS({ type: 'media_source/resolve_media', media_content_id: id });
    const full = this._hass.hassUrl ? this._hass.hassUrl(url) : url;
    this._urls.set(id, { url: full, until: Date.now() + 3600000 });
    return full;
  }

  _show(clip, offset = 0, play = this._options.autoplay !== false) {
    if (clip.id !== this._clip?.id) {
      this._stop();
      this._clip = clip;
      this._setZoom(1);
      this._poster(clip);
    }
    this._from = offset;
    this._failed = false;
    if (this._video.getAttribute('src')) {
      this._video.currentTime = offset;
      if (play) this._play();
    } else if (play) this._load();
    this._draw();
  }

  // The picture saved with it, until the video plays
  async _poster(clip) {
    this._video.removeAttribute('poster');
    if (!clip.image) return;
    const url = await this._url(clip.image).catch(() => '');
    if (url && clip === this._clip) this._video.poster = url;
  }

  async _load() {
    const clip = this._clip;
    if (!clip || this._wait) return;
    const wait = new AbortController();
    this._wait = wait;
    this._busy = true;
    this._failed = false;
    const copied = dbRecCopied(clip.id);
    // Allowed to play with its sound by this very tap, long gone once the copy is there
    if (copied) this._video.load();
    const late = copied && setTimeout(() => {
      this._copying = this._wait === wait;
      this._drawPlayer();
    }, 1500);
    this._drawPlayer();
    try {
      const url = await this._url(clip.id);
      if (copied && !wait.signal.aborted) await dbRecReady(url, wait.signal);
      if (wait.signal.aborted) return;
      this._wait = null;
      this._copying = false;
      this._video.src = url;
      this._video.playbackRate = this._speed;
      const a = this._q('.dl');
      a.href = url;
      a.download = `${clip.day}_${dbRecClock('en-GB', clip.start, true).replace(/:/g, '-')}.mp4`;
      this._play();
    } catch (_e) {
      if (wait.signal.aborted) return;
      this._urls.delete(clip.id);
      this._stop();
      this._failed = true;
    } finally {
      clearTimeout(late);
    }
    this._drawPlayer();
  }

  _play() {
    // Refused with the sound on (no tap yet): once more without it
    this._video.play()?.catch((err) => {
      if (err?.name !== 'NotAllowedError' || this._video.muted) return;
      this._video.muted = true;
      this._video.play()?.catch(() => {});
    });
  }

  // Paused; not played later either when it is still waited for
  _pause() {
    if (!this._wait) this._video?.pause();
    else {
      this._stop();
      this._drawPlayer();
    }
  }

  // The video let go: its download stops
  _stop() {
    const v = this._video;
    this._wait?.abort();
    this._wait = null;
    this._copying = false;
    this._busy = false;
    this._failed = false;
    if (!v?.getAttribute('src')) return;
    v.pause();
    v.removeAttribute('src');
    v.load();
    this._q('.dl').removeAttribute('href');
  }

  // The length of the recording: the video's own once known, else what its name says
  _length() {
    const d = this._video?.duration;
    return Number.isFinite(d) && d > 0 ? d : this._clip?.end ? this._clip.end - this._clip.start : 0;
  }

  _setZoom(k, x = this._zoom.x, y = this._zoom.y) {
    const max = (k - 1) / 2;
    const keep = (v) => Math.max(-max, Math.min(max, v));
    this._zoom = { k, x: keep(x), y: keep(y) };
    const { x: a, y: b } = this._zoom;
    this._video.style.transform = k > 1 ? `translate(${(a * 100).toFixed(2)}%, ${(b * 100).toFixed(2)}%) scale(${k})` : '';
    this._q('.screen').classList.toggle('zoomed', k > 1);
    this._drawPlayer();
  }

  _shot() {
    const v = this._video;
    if (!v.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d').drawImage(v, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${this._clip.day}_${dbRecClock('en-GB', this._clip.start + v.currentTime, true).replace(/:/g, '-')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }, 'image/png');
  }

  _full() {
    const stage = this._q('.stage');
    if (document.fullscreenElement) document.exitFullscreen?.();
    else if (stage.requestFullscreen) dbGoFull(stage);
    else this._video.webkitEnterFullscreen?.(); // iPhone: the video alone
  }

  // ── Drawing ──
  _q(sel) {
    return this.shadowRoot.querySelector(sel);
  }

  _build() {
    this._frame = true;
    const t = (k) => esc(this._t(k));
    const btn = (act, icon, key, extra = '') => `<button data-act="${act}" title="${t(key)}" aria-label="${t(key)}"${extra}><ha-icon icon="${icon}"></ha-icon></button>`;
    this.shadowRoot.innerHTML = `<style>${DB_REC_STYLE}</style><div class="bar"></div>
      <div class="stage"><div class="screen"><video playsinline preload="metadata"></video><div class="when"></div><div class="hint"></div><button class="big" data-act="play" title="${t('rec_play')}" aria-label="${t('rec_play')}"><ha-icon icon="mdi:play"></ha-icon></button></div>
      <div class="seek"><span class="pos"></span><input type="range" min="0" max="1" step="0.1" value="0" aria-label="${t('rec_position')}"><span class="len"></span></div>
      <div class="ctl">${btn('play', 'mdi:play', 'rec_play')}${btn('sound', 'mdi:volume-high', 'rec_sound')}<button data-act="speed" title="${t('rec_speed')}"></button><button data-act="zoom" title="${t('rec_zoom')}"></button><span class="gap"></span>
      ${btn('fav', 'mdi:star-outline', 'rec_fav')}${btn('shot', 'mdi:camera-outline', 'rec_picture')}<a class="dl" title="${t('rec_download')}" aria-label="${t('rec_download')}"><ha-icon icon="mdi:download"></ha-icon></a>${btn('full', 'mdi:fullscreen', 'rec_fullscreen')}<button data-act="live" title="${t('rec_live')}" aria-label="${t('rec_live')}"><ha-icon icon="mdi:cctv"></ha-icon><span class="lbl">${t('rec_live')}</span></button></div></div>
      <div class="day" role="presentation"></div><div class="hours"></div><div class="strip"></div>`;
    this._video = this._q('video');
    this._drawn = {};
    this._q('.bar').onchange = (ev) => ev.target.localName === 'select' && this._goDay(ev.target.value);
    const v = this._video;
    v.onloadedmetadata = () => {
      if (this._from) v.currentTime = this._from;
      this._from = 0;
      this._drawPlayer();
    };
    v.onwaiting = v.onloadstart = () => this._setBusy(true);
    v.onplaying = v.oncanplay = () => this._setBusy(false);
    v.onplay = v.onpause = v.onended = v.onvolumechange = v.ontimeupdate = () => this._drawPlayer();
    v.onerror = () => {
      if (!v.getAttribute('src')) return;
      // Its address may have run out: a new one is asked for with the next try
      this._urls.delete(this._clip?.id);
      this._stop();
      this._failed = true;
      this._drawPlayer();
    };
    const seek = this._q('.seek input');
    seek.oninput = () => {
      if (v.getAttribute('src')) v.currentTime = Number(seek.value);
      else this._show(this._clip, Number(seek.value));
    };
    this._bindPan(this._q('.screen'));
  }

  _setBusy(on) {
    if (on === !!this._busy || (on && !this._video.getAttribute('src'))) return;
    this._busy = on;
    this._drawPlayer();
  }

  // A zoomed image follows the finger or the mouse; a double tap zooms in, and back
  _bindPan(screen) {
    let from = null;
    screen.onpointerdown = (ev) => {
      if (this._zoom.k === 1 || ev.composedPath().some((n) => n.localName === 'button')) return;
      from = { px: ev.clientX, py: ev.clientY, x: this._zoom.x, y: this._zoom.y };
      screen.setPointerCapture?.(ev.pointerId);
    };
    screen.onpointermove = (ev) => {
      if (!from) return;
      const { width, height } = screen.getBoundingClientRect();
      this._setZoom(this._zoom.k, from.x + (ev.clientX - from.px) / width, from.y + (ev.clientY - from.py) / height);
    };
    screen.onpointerup = screen.onpointercancel = () => {
      from = null;
    };
    screen.ondblclick = (ev) => {
      if (this._zoom.k > 1) this._setZoom(1);
      else {
        const r = screen.getBoundingClientRect();
        this._setZoom(2, (0.5 - (ev.clientX - r.left) / r.width) * 2, (0.5 - (ev.clientY - r.top) / r.height) * 2);
      }
    };
  }

  // A part drawn again only when it changes: a click or a scroll on it is never lost
  _set(sel, html) {
    if (this._drawn[sel] === html) return false;
    this._drawn[sel] = html;
    this._q(sel).innerHTML = html;
    return true;
  }

  // An hour, as the user's profile writes them (12 or 24 hours), else as the language does
  _clock(s, seconds) {
    const format = this._hass?.locale?.time_format;
    return dbRecClock(this._lang, s, seconds, format === '12' ? true : format === '24' ? false : undefined);
  }

  _dayName(day) {
    if (day === dbRecToday()) return this._t('rec_today');
    if (day === dbRecToday(-1)) return this._t('rec_yesterday');
    const name = new Date(`${day}T12:00:00`).toLocaleDateString(this._lang, { weekday: 'long', day: 'numeric', month: 'long' });
    return name.charAt(0).toUpperCase() + name.slice(1);
  }

  _draw() {
    if (!this._frame) return;
    const t = (k, v) => esc(this._t(k, v));
    const days = this._days || [];
    const at = days.findIndex((d) => d.day === this._day);
    const step = (by, icon, key) => {
      const to = days[at + by];
      return `<button class="rnd" data-act="day" data-day="${to?.day || ''}" title="${t(key)}" aria-label="${t(key)}"${at < 0 || !to ? ' disabled' : ''}><ha-icon icon="${icon}"></ha-icon></button>`;
    };
    this._set(
      '.bar',
      (days.length
        ? `${step(1, 'mdi:chevron-left', 'rec_prev_day')}<select aria-label="${t('rec_day')}">${days.map((d) => `<option value="${d.day}"${d.day === this._day ? ' selected' : ''}>${esc(this._dayName(d.day))}</option>`).join('')}</select>${step(-1, 'mdi:chevron-right', 'rec_next_day')}`
        : '') +
        (this._sources.length > 1 ? this._sources.map((s) => `<button class="chip${s.key === this._key ? ' on' : ''}" data-act="cam" data-key="${esc(s.key)}" aria-pressed="${s.key === this._key}">${esc(s.title)}</button>`).join('') : '') +
        (this._favs.length || this._favsOn ? `<button class="chip favs${this._favsOn ? ' on' : ''}" data-act="favs" aria-pressed="${!!this._favsOn}"><ha-icon icon="mdi:star"></ha-icon>${t('rec_favs')}</button>` : ''),
    );
    const list = this._list();
    const none = !this._clip && !list.length;
    this._q('.stage').hidden = none;
    const ribbon = !this._favsOn && list.length > 0;
    this._q('.day').hidden = !ribbon;
    this._q('.hours').hidden = !ribbon;
    if (ribbon) {
      const pct = (s) => ((s / DB_REC_DAY) * 100).toFixed(3);
      this._set('.day', `${list.map((c) => `<i class="${c.id === this._clip?.id ? 'sel' : ''}" style="left:${pct(c.start)}%;width:${pct(Math.min(DB_REC_DAY, c.end ?? c.start) - c.start)}%"></i>`).join('')}<b hidden></b>`);
      this._set('.hours', [0, 6, 12, 18, 24].map((h) => `<span>${esc(this._clock(h * 3600))}</span>`).join(''));
    }
    const strip = none
      ? `<div class="none">${this._error ? t('rec_error', { e: this._error }) : this._asking || (this._day && !this._clips) ? t('rec_loading') : this._favsOn ? t('rec_no_favs') : t(days.length ? 'rec_none' : 'rec_no_days')}</div>`
      : list
          .map((c) => {
            const when = this._favsOn ? new Date(`${c.day}T12:00:00`).toLocaleDateString(this._lang, { day: 'numeric', month: 'short' }) : c.end ? dbRecLength(c.end - c.start) : '';
            return `<button class="clip${c.id === this._clip?.id ? ' sel' : ''}" data-act="clip" data-id="${esc(c.id)}" title="${esc([c.title, this._clock(c.start, true)].filter(Boolean).join(' · '))}"><div class="th"><ha-icon icon="mdi:play-circle-outline"></ha-icon>${this._isFav(c) ? '<ha-icon class="fv" icon="mdi:star"></ha-icon>' : ''}</div><div class="tx"><b>${esc(this._clock(c.start))}</b><span>${esc(when)}</span></div></button>`;
          })
          .join('');
    if (this._set('.strip', strip)) {
      this._thumbs(list);
      const [el, host] = [this._q('.clip.sel'), this._q('.strip')];
      if (el && host.clientWidth) host.scrollLeft = el.offsetLeft - host.offsetLeft - (host.clientWidth - el.offsetWidth) / 2;
    }
    this._drawPlayer();
  }

  _list() {
    return this._favsOn ? [...this._favs].sort((a, b) => (a.day === b.day ? a.start - b.start : a.day < b.day ? 1 : -1)) : this._clips || [];
  }

  // The pictures saved with the recordings, only for those on screen; the first frame of each with `thumbnails: true`
  _thumbs(list) {
    this._io?.disconnect();
    if (typeof IntersectionObserver !== 'function') return;
    this._io = new IntersectionObserver((seen) => {
      for (const s of seen) {
        if (!s.isIntersecting) continue;
        this._io.unobserve(s.target);
        const clip = list.find((c) => c.id === s.target.dataset.id);
        if (clip) this._thumb(s.target.querySelector('.th'), clip);
      }
    });
    for (const el of this.shadowRoot.querySelectorAll('.clip')) {
      const clip = list.find((c) => c.id === el.dataset.id);
      if (clip?.image || clip?.thumbnail || this._options.thumbnails) this._io.observe(el);
    }
  }
  async _thumb(el, clip) {
    try {
      if (clip.image || clip.thumbnail) {
        const url = clip.image ? await this._url(clip.image) : clip.thumbnail;
        el.style.backgroundImage = `url("${url.replace(/["\\\n]/g, encodeURIComponent)}")`;
      } else {
        const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'metadata', src: `${await this._url(clip.id)}#t=0.5` });
        el.prepend(v);
      }
      el.querySelector('ha-icon:not(.fv)')?.remove();
    } catch (_e) {
      // no picture: the play icon stays
    }
  }

  _drawPlayer() {
    if (!this._frame || !this._clip) return;
    const v = this._video;
    const c = this._clip;
    const loaded = !!v.getAttribute('src');
    const pos = loaded ? v.currentTime || this._from || 0 : this._from || 0;
    const len = this._length();
    const playing = loaded && !v.paused && !v.ended;
    const text = (sel, s) => {
      const el = this._q(sel);
      if (el.textContent !== s) el.textContent = s;
    };
    text('.when', `${this._favsOn || c.day !== dbRecToday() ? `${new Date(`${c.day}T12:00:00`).toLocaleDateString(this._lang, { day: 'numeric', month: 'short' })} · ` : ''}${this._clock(c.start + pos, true)}`);
    text('.pos', dbRecLength(pos));
    text('.len', len ? dbRecLength(len) : '');
    const seek = this._q('.seek input');
    if (seek.max !== String(len || 1)) seek.max = String(len || 1);
    seek.value = String(pos);
    this._set('.hint', this._failed ? `<ha-icon icon="mdi:video-off-outline"></ha-icon>${esc(this._t('rec_failed'))}` : this._busy ? `<span class="spin"></span>${esc(this._t(this._copying ? 'rec_copying' : 'rec_loading'))}` : '');
    this._q('.big').hidden = playing || !!this._busy || !!this._failed;
    const icon = (act, name, key, on) => {
      const b = this._q(`.ctl [data-act="${act}"]`);
      const i = b.querySelector('ha-icon');
      if (i.getAttribute('icon') !== name) i.setAttribute('icon', name);
      if (key && b.title !== this._t(key)) {
        b.title = this._t(key);
        b.setAttribute('aria-label', b.title);
      }
      b.classList.toggle('on', !!on);
    };
    icon('play', playing ? 'mdi:pause' : 'mdi:play', playing ? 'rec_pause' : 'rec_play');
    icon('sound', v.muted ? 'mdi:volume-off' : 'mdi:volume-high');
    const fav = this._isFav(c);
    icon('fav', fav ? 'mdi:star' : 'mdi:star-outline', fav ? 'rec_unfav' : 'rec_fav', fav);
    const num = (n) => n.toLocaleString(this._lang);
    text('.ctl [data-act="speed"]', `${num(this._speed)}×`);
    this._q('.ctl [data-act="speed"]').classList.toggle('on', this._speed !== 1);
    const zoom = this._q('.ctl [data-act="zoom"]');
    if (this._zoomDrawn !== this._zoom.k) {
      this._zoomDrawn = this._zoom.k;
      zoom.innerHTML = `<ha-icon icon="mdi:magnify-plus-outline"></ha-icon>${this._zoom.k > 1 ? `${num(this._zoom.k)}×` : ''}`;
      zoom.classList.toggle('on', this._zoom.k > 1);
    }
    this._q('.ctl [data-act="shot"]').disabled = !v.videoWidth;
    this._q('.dl').hidden = !loaded;
    const cursor = this._q('.day b');
    if (cursor) {
      cursor.hidden = c.day !== this._day;
      cursor.style.left = `${(((c.start + pos) / DB_REC_DAY) * 100).toFixed(3)}%`;
    }
  }

  _click(ev) {
    const path = ev.composedPath();
    const day = path.find((n) => n.classList?.contains?.('day'));
    if (day && this._clips?.length) {
      const r = day.getBoundingClientRect();
      const hit = dbRecAt(this._clips, ((ev.clientX - r.left) / r.width) * DB_REC_DAY, (8 / r.width) * DB_REC_DAY);
      this._show(hit.clip, hit.offset);
      return;
    }
    const el = path.find((n) => n.dataset?.act);
    if (!el || el.disabled) return;
    const next = (list, v) => list[(list.indexOf(v) + 1) % list.length];
    switch (el.dataset.act) {
      case 'day':
        this._goDay(el.dataset.day);
        break;
      case 'cam':
        this._favsOn = false;
        if (el.dataset.key !== this._key) this._pick(el.dataset.key);
        else this._draw();
        break;
      case 'favs':
        this._favsOn = !this._favsOn;
        // Back to the day: one of its recordings, not a favourite of another one
        if (!this._favsOn && this._clip?.day !== this._day) {
          this._stop();
          this._clip = null;
          if (this._clips?.length) this._show(this._clips.at(-1), 0, false);
        }
        this._draw();
        break;
      case 'clip': {
        const clip = this._list().find((c) => c.id === el.dataset.id);
        if (clip) this._show(clip);
        break;
      }
      case 'play':
        if (!this._video.getAttribute('src')) this._load();
        else if (this._video.paused) this._play();
        else this._video.pause();
        break;
      case 'sound':
        this._video.muted = !this._video.muted;
        break;
      case 'speed':
        this._speed = next(DB_REC_SPEEDS, this._speed);
        this._video.playbackRate = this._speed;
        this._drawPlayer();
        break;
      case 'zoom':
        this._setZoom(next(DB_REC_ZOOMS, DB_REC_ZOOMS.includes(this._zoom.k) ? this._zoom.k : 1));
        break;
      case 'shot':
        this._shot();
        break;
      case 'fav':
        this._toggleFav();
        break;
      case 'full':
        this._full();
        break;
      case 'live':
        this._pause();
        if (document.fullscreenElement) document.exitFullscreen?.();
        this.dispatchEvent(new CustomEvent('db-recordings-live', { detail: { key: this._key }, bubbles: true, composed: true }));
        break;
      default:
    }
  }
}
if (!customElements.get('db-recordings')) customElements.define('db-recordings', DbRecordings);
