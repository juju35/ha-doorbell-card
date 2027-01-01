// ── db-recordings: a camera's recordings on a timeline (juju35/ha-camera#151) ────────────────
// The day (previous / next, or picked in the list), the player with its own controls (play, position, speed, zoom,
// sound, picture, download, favourite, fullscreen, back to live), the 24 hours of the day with a block per recording,
// and the recordings side by side with their hour. Nothing is asked until it is on the page, and no video is loaded
// before it is chosen. The favourites are kept with the Home Assistant user: the same on every device.
import { dbGoFull } from "./video-zoom.js";
import { esc } from "./helpers.js";
import { DB_REC_TRIGGER_ICONS, dbRecAltQuality, dbRecAt, dbRecClips, dbRecCopied, dbRecDays, dbRecIsHls, dbRecKeepRate, dbRecLive, dbRecLiveId, dbRecNative, dbRecPlayer, dbRecRate, dbRecReady, dbRecSigned } from "./recordings-source.js";

export const DB_REC_SPEEDS = [0.5, 1, 1.5, 2, 4];
export const DB_REC_ZOOMS = [1, 1.5, 2, 3, 4];
export const DB_REC_REFRESH_MS = 60000;
const DB_REC_DAY = 86400;
const DB_REC_FAVS = 'doorbell_card_recordings';

export const DB_REC_STYLE = `
  :host { display: block; container-type: inline-size; color: var(--primary-text-color); --a: var(--primary-color, #03a9f4); }
  [hidden], :host([solo]) :is(.bar, .day, .hours, .strip, [data-act="prev"], [data-act="next"]) { display: none !important; }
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
  .kinds { display: inline-flex; flex-wrap: wrap; gap: 6px; } .kinds.own { flex-basis: 100%; }
  .stor[hidden] { display: none; }
  .stor:not([hidden]) { display: inline-flex; align-items: center; gap: 4px; padding: 0 9px; height: 28px; border-radius: 14px; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--secondary-text-color); background: var(--secondary-background-color, rgba(127,127,127,.12)); --mdc-icon-size: 15px; }
  .stage { border-radius: 12px; overflow: hidden; background: #0d0f12; color: #fff; display: flex; flex-direction: column; }
  .screen { position: relative; aspect-ratio: 16 / 9; overflow: hidden; touch-action: pan-y; }
  .screen.zoomed { touch-action: none; cursor: grab; }
  .screen video, .screen ha-hls-player { width: 100%; height: 100%; display: block; object-fit: contain; --video-max-height: 100%; }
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
  .day i { position: absolute; top: 5px; bottom: 5px; min-width: 2px; border-radius: 2px; background: color-mix(in srgb, var(--a) 60%, transparent); opacity: .45; }
  .day i.ai, .day i.sel { opacity: 1; }
  .day i.sel { background: var(--a); }
  .day b { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--warning-color, #ffa600); pointer-events: none; }
  .scrub { position: absolute; top: 50%; transform: translate(-50%, -50%); padding: 2px 7px; border-radius: 999px; font-size: 11px; font-weight: 500; font-variant-numeric: tabular-nums; color: #fff; background: rgba(14,16,20,.72); backdrop-filter: blur(8px); pointer-events: none; white-space: nowrap; z-index: 2; }
  .hours { display: flex; justify-content: space-between; font-size: 11px; color: var(--secondary-text-color); margin: 3px 0 10px; font-variant-numeric: tabular-nums; }
  .strip { display: flex; gap: 8px; overflow-x: auto; padding: 2px 2px 8px; scrollbar-width: thin; overscroll-behavior-x: contain; }
  .clip { flex: none; width: 112px; border-radius: 9px; overflow: hidden; background: var(--secondary-background-color, rgba(127,127,127,.12)); }
  .clip .th { position: relative; height: 63px; background: #20232a center / cover; display: grid; place-items: center; color: rgba(255,255,255,.55); --mdc-icon-size: 22px; overflow: hidden; }
  .clip .th video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .clip .th .fv { position: absolute; right: 4px; top: 4px; color: #fac775; --mdc-icon-size: 15px; }
  .clip .th .tr { position: absolute; left: 4px; top: 4px; padding: 2px 4px; border-radius: 999px; background: rgba(14,16,20,.65); color: #fff; --mdc-icon-size: 13px; display: inline-flex; }
  .clip .tx { display: flex; justify-content: space-between; gap: 4px; padding: 4px 7px 5px; font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .clip .tx span { color: var(--secondary-text-color); overflow: hidden; text-overflow: ellipsis; }
  .clip.sel { outline: 2px solid var(--a); outline-offset: -2px; } .clip.sel .tx b { color: var(--a); }
  .none { padding: 14px 4px; font-size: 14px; color: var(--secondary-text-color); }
  @container (max-width: 420px) { .bar select { max-width: 150px; } .ctl .lbl { display: none; } .ctl { gap: 0; padding: 4px 4px 8px; flex-wrap: nowrap; } .ctl button, .ctl a { flex: 0 1 36px; min-width: auto; padding: 0; } }
  @media (prefers-reduced-motion: reduce) { .spin { animation-duration: 3s; } }
  /* animations: false */
  :host([still]) * { animation: none !important; transition: none !important; }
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

// From one player to the other (one camera, all of them): the place the first one took, kept until the second is drawn
let dbRecPlace = 0;

/** What the two players share: the addresses of the media, the hours, the days, and the parts drawn only on a change. */
class DbRecordingsBase extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.addEventListener('click', (ev) => this._click(ev));
    this.shadowRoot.addEventListener('keydown', (ev) => this._onKey(ev));
    this._urls = new Map();
    this._sources = [];
    this._speed = 1;
  }

  connectedCallback() {
    this._timer ??= setInterval(() => this._refresh(), DB_REC_REFRESH_MS);
    this._start();
  }

  // Moved in the page in one go (a panel drawn again), the videos go on; gone for good, they are let go
  disconnectedCallback() {
    queueMicrotask(() => {
      if (this.isConnected) return;
      clearInterval(this._timer);
      this._timer = undefined;
      this._leave();
      this._days = null;
      this._frame = false;
    });
  }

  // ── The player ──
  // The address of a media, signed by Home Assistant; HLS playback tokens (Reolink) are never cached.
  async _resolve(id) {
    const hit = this._urls.get(id);
    if (hit && hit.until > Date.now()) return { url: hit.url, hls: false };
    const { url, mime_type: mime } = await this._hass.callWS({ type: 'media_source/resolve_media', media_content_id: id });
    const full = this._hass.hassUrl ? this._hass.hassUrl(url) : url;
    const hls = dbRecIsHls(full, mime);
    if (!hls) this._urls.set(id, { url: full, until: Date.now() + 3600000 });
    return { url: full, hls };
  }

  // The address of a recording once it can be played from `offset`: a copy from the camera (Tapo Cameras) while it goes on
  // (`live`), or once it is whole when that fails or with `whole`.
  async _playable(id, offset, signal, whole) {
    if (!dbRecCopied(id)) return this._resolve(id);
    if (!whole && !(this._urls.get(id)?.until > Date.now())) {
      try {
        const media = await this._resolve(dbRecLiveId(id));
        if (!media.hls) return media;
        if (!signal.aborted) await dbRecLive(media.url, offset, signal);
        return { ...media, live: true };
      } catch (err) {
        // An older ha-tapo, or a copy that started without it
        if (signal.aborted) throw err;
      }
    }
    const media = await this._resolve(id);
    if (!signal.aborted) await dbRecReady(media.url, signal);
    return media;
  }

  // An address that does not play: a new one is asked for with the next try
  _forget(id) {
    this._urls.delete(id);
    this._urls.delete(dbRecLiveId(id));
  }

  async _url(id) {
    return (await this._resolve(id)).url;
  }

  // A clip's preview image: a saved media item, or an authenticated /api/... thumbnail signed for <img>/<video>.
  async _thumbUrl(clip) {
    if (clip.image) return this._url(clip.image);
    const t = clip.thumbnail || '';
    if (t.startsWith('/api/') && !t.includes('authSig=')) return dbRecSigned(this._hass, t).catch(() => t);
    return t;
  }

  async _ensureHls() {
    if (customElements.get('ha-hls-player')) return true;
    const entity = Object.keys(this._hass?.states || {}).find((k) => k.startsWith('camera.'));
    if (entity) await dbRecPlayer(entity).catch(() => {});
    return !!customElements.get('ha-hls-player');
  }

  async _mountHls(video, url, { fit = 'contain', muted = false, autoPlay = true, live = false, onFatal } = {}) {
    await this._ensureHls();
    const el = Object.assign(document.createElement('ha-hls-player'), { fitMode: fit, playsInline: true, muted, autoPlay, controls: false, url });
    if (onFatal) {
      // Its message is drawn after the event. A copy that stops (`live`) is not tried again: its file is asked for
      el.addEventListener('streams', async (ev) => {
        if (ev.detail?.hasVideo !== false || ev.detail?.hasAudio !== false) return;
        await el.updateComplete;
        if (el.shadowRoot?.querySelector(live ? 'ha-alert' : 'ha-alert.fatal')) onFatal(el);
      });
    }
    video.hidden = true;
    video.after(el);
    await el.updateComplete;
    const played = el.videoElement || el.shadowRoot?.querySelector('video') || null;
    if (played && live) dbRecKeepRate(played);
    return { el, video: played };
  }

  // ── Drawing ──
  _q(sel) {
    return this.shadowRoot.querySelector(sel);
  }

  // A part drawn again only when it changes: a click or a scroll on it is never lost
  _set(sel, html) {
    if (this._drawn[sel] === html) return false;
    this._drawn[sel] = html;
    this._q(sel).innerHTML = html;
    return true;
  }

  // An attribute or a property written only when it changes: this is drawn several times a second
  _write(el, key, value) {
    if (el[key] !== value) el[key] = value;
  }

  // The place taken stays while another day or camera is read: shorter for a moment, the page would go up
  _hold(height = this.offsetHeight) {
    if (height) this.style.minHeight = `${height}px`;
  }
  _handOver() {
    dbRecPlace = this.offsetHeight;
  }
  _takeOver() {
    this._hold(dbRecPlace);
    dbRecPlace = 0;
  }
  _release() {
    if (this.style.minHeight) this.style.minHeight = '';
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

  _hours() {
    return [0, 6, 12, 18, 24].map((h) => `<span>${esc(this._clock(h * 3600))}</span>`).join('');
  }

  // The days (the latest first): previous, the list, next
  _dayBar(days, day) {
    if (!days.length) return '';
    const t = (k) => esc(this._t(k));
    const at = days.indexOf(day);
    const step = (by, icon, key) => {
      const to = days[at + by];
      return `<button class="rnd" data-act="day" data-day="${to || ''}" title="${t(key)}" aria-label="${t(key)}"${at < 0 || !to ? ' disabled' : ''}><ha-icon icon="${icon}"></ha-icon></button>`;
    };
    const options = days.map((d) => `<option value="${d}"${d === day ? ' selected' : ''}>${esc(this._dayName(d))}</option>`).join('');
    return `${step(1, 'mdi:chevron-left', 'rec_prev_day')}<select aria-label="${t('rec_day')}">${options}</select>${step(-1, 'mdi:chevron-right', 'rec_next_day')}`;
  }

  _bindScrub(host, trackEl) {
    if (!host) return;
    const getTrack = typeof trackEl === 'function' ? trackEl : () => trackEl || host;
    host.addEventListener('pointermove', (ev) => {
      const tip = host.querySelector('.scrub');
      const track = getTrack();
      if (!tip || !track) return;
      const r = track.getBoundingClientRect();
      if (!r.width || ev.clientX < r.left || ev.clientX > r.right) {
        if (!tip.hidden) tip.hidden = true;
        return;
      }
      const frac = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
      const txt = this._clock(frac * DB_REC_DAY);
      if (tip.textContent !== txt) tip.textContent = txt;
      const hr = host.getBoundingClientRect();
      tip.style.left = `${(ev.clientX - hr.left).toFixed(1)}px`;
      if (tip.hidden) tip.hidden = false;
    });
    host.addEventListener('pointerleave', () => {
      const tip = host.querySelector('.scrub');
      if (tip && !tip.hidden) tip.hidden = true;
    });
  }
}

export class DbRecordings extends DbRecordingsBase {
  constructor() {
    super();
    this._options = {};
    this._zoom = { k: 1, x: 0, y: 0 };
    this._favs = [];
    this._trig = '';
    this._recHd = false;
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
    else if (this._frame) this._drawStorage();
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

  _leave() {
    this._io?.disconnect();
    this._io = undefined;
    this._stop();
    this._clip = null;
  }

  _source() {
    return this._sources.find((s) => s.key === this._key);
  }

  _pick(key) {
    if (this._frame) this._hold();
    this._key = key;
    this._trig = '';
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
    if (box && (!box.width || box.bottom < 0 || box.top > window.innerHeight)) return;
    this._loadDays(true);
  }

  async _goDay(day) {
    this._hold();
    this._day = day;
    this._trig = '';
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

  _media() {
    return this._hlsVideo || this._video;
  }

  _loaded() {
    return !!(this._hlsEl || this._video?.getAttribute('src'));
  }

  _show(clip, offset = 0, play = this._options.autoplay !== false) {
    if (clip.id !== this._clip?.id) {
      this._stop();
      this._clip = clip;
      this._setZoom(1);
      this._poster(clip);
    }
    // Not copied that far yet, or another moment than the one waited for: asked for again from there
    const waiting = !!this._wait;
    if (this._beyond(offset) || (waiting && offset !== this._from && dbRecCopied(clip.id))) this._stop();
    this._ahead = null;
    this._from = offset;
    this._failed = false;
    if (this._loaded()) {
      this._media().currentTime = offset;
      if (play) this._play();
    } else if (play || waiting) this._load();
    this._draw();
  }

  // A moment the copy being played has not reached
  _beyond(offset) {
    const ranges = this._live && this._loaded() && this._media().seekable;
    return !!ranges?.length && offset > ranges.end(ranges.length - 1) + 1;
  }

  // The recording being copied can't be played on the way: from the same moment, once it is whole
  _loadWhole() {
    if (!this._live) return false;
    const at = this._media()?.currentTime || this._from || 0;
    this._stop();
    this._whole = this._clip.id;
    this._from = at;
    this._load();
    return true;
  }

  // The picture saved with it, until the video plays
  async _poster(clip) {
    this._video.removeAttribute('poster');
    if (!clip.image && !clip.thumbnail) return;
    const url = await this._thumbUrl(clip).catch(() => '');
    if (url && clip === this._clip) this._video.poster = url;
  }

  _clipId(clip) {
    return this._recHd && clip ? dbRecAltQuality(clip.id) || clip.id : clip?.id;
  }

  async _load() {
    const clip = this._clip;
    if (!clip || this._wait) return;
    const mediaId = this._clipId(clip);
    const wait = new AbortController();
    this._wait = wait;
    this._busy = true;
    this._failed = false;
    const copied = dbRecCopied(mediaId);
    // Allowed to play with its sound by this very tap, long gone once the copy is there
    if (copied) this._video.load();
    const late = copied && setTimeout(() => {
      this._copying = this._wait === wait;
      this._drawPlayer();
    }, 1500);
    this._drawPlayer();
    try {
      const { url, hls, live } = await this._playable(mediaId, this._from || 0, wait.signal, this._whole === clip.id);
      if (wait.signal.aborted) return;
      this._hls = hls;
      this._live = !!live;
      if (dbRecNative(this._video, hls, live)) {
        this._wait = null;
        this._copying = false;
        this._video.src = url;
        dbRecRate(this._video, this._speed);
        const a = this._q('.dl');
        if (!hls) {
          a.href = url;
          a.download = `${clip.day}_${dbRecClock('en-GB', clip.start, true).replace(/:/g, '-')}.mp4`;
        } else a.removeAttribute('href');
        this._play();
      } else {
        const mounted = await this._mountHls(this._video, url, {
          fit: 'contain',
          muted: this._video.muted,
          autoPlay: true,
          live,
          onFatal: (el) => {
            if (this._hlsEl !== el || this._loadWhole()) return;
            this._stop();
            this._failed = true;
            this._drawPlayer();
          },
        });
        if (wait.signal.aborted) {
          mounted.el.remove();
          this._video.hidden = false;
          return;
        }
        this._wait = null;
        this._copying = false;
        this._hlsEl = mounted.el;
        this._hlsVideo = mounted.video;
        if (mounted.video) {
          this._bindVideo(mounted.video);
          dbRecRate(mounted.video, this._speed);
          mounted.video.muted = this._video.muted;
          if (live) this._play();
        } else if (this._loadWhole()) return; // no player for it here
      }
    } catch (_e) {
      if (wait.signal.aborted) return;
      this._forget(mediaId);
      this._stop();
      this._failed = true;
    } finally {
      clearTimeout(late);
    }
    this._drawPlayer();
  }

  _play() {
    const v = this._media();
    // Refused with the sound on (no tap yet): once more without it
    v.play()?.catch((err) => {
      if (err?.name !== 'NotAllowedError' || v.muted) return;
      v.muted = true;
      this._video.muted = true;
      if (this._hlsEl) this._hlsEl.muted = true;
      v.play()?.catch(() => {});
    });
  }

  // Paused; not played later either when it is still waited for
  _pause() {
    if (!this._wait) this._media()?.pause();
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
    this._hls = false;
    this._live = false;
    this._pos = 0;
    if (this._hlsEl) {
      this._hlsEl.remove();
      this._hlsEl = null;
      this._hlsVideo = null;
      if (v) {
        v.hidden = false;
        v.style.transform = '';
      }
    }
    if (!v?.getAttribute('src')) return;
    v.pause();
    v.removeAttribute('src');
    v.load();
    this._q('.dl').removeAttribute('href');
  }

  // The length of the recording: the video's own once known, else what its name says
  _length() {
    // Being copied: the video only knows what is there
    if (this._live && this._clip?.end) return this._clip.end - this._clip.start;
    const d = this._media()?.duration;
    return Number.isFinite(d) && d > 0 ? d : this._clip?.end ? this._clip.end - this._clip.start : 0;
  }

  _setZoom(k, x = this._zoom.x, y = this._zoom.y) {
    const max = (k - 1) / 2;
    const keep = (v) => Math.max(-max, Math.min(max, v));
    this._zoom = { k, x: keep(x), y: keep(y) };
    const { x: a, y: b } = this._zoom;
    const target = this._hlsEl || this._video;
    if (target) target.style.transform = k > 1 ? `translate(${(a * 100).toFixed(2)}%, ${(b * 100).toFixed(2)}%) scale(${k})` : '';
    this._q('.screen').classList.toggle('zoomed', k > 1);
    this._drawPlayer();
  }

  _shot() {
    const v = this._media();
    if (!v?.videoWidth) return;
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
    else this._media()?.webkitEnterFullscreen?.(); // iPhone: the video alone
  }

  _bindVideo(v) {
    v.onloadedmetadata = () => {
      if (this._from) v.currentTime = this._from;
      this._from = 0;
      if (this._back === false) v.pause();
      this._back = undefined;
      this._drawPlayer();
    };
    // Home Assistant's player lets its video go while the page is hidden, and starts again after: where it was, paused if it was
    v.onemptied = () => {
      if (v !== this._hlsVideo || !this._pos) return;
      this._from = this._pos;
      this._back = this._on;
    };
    v.onwaiting = v.onloadstart = () => this._setBusy(true);
    v.onplaying = v.oncanplay = () => this._setBusy(false);
    v.onplay = v.onpause = (ev) => {
      this._on = ev.type === 'play';
      this._drawPlayer();
    };
    v.onvolumechange = () => this._drawPlayer();
    v.ontimeupdate = () => {
      if (v.readyState) this._pos = v.currentTime;
      this._drawPlayer();
    };
    v.onended = () => {
      this._drawPlayer();
      if (!this._clip || this._favsOn) return;
      const list = this._list();
      const idx = list.findIndex((x) => x.id === this._clip.id);
      const next = idx >= 0 ? list[idx + 1] : null;
      const end = this._clip.end ?? (Number.isFinite(v.duration) ? this._clip.start + v.duration : null);
      if (next && end !== null && next.start - end <= 5 && next.day === this._clip.day) this._show(next, 0, true);
    };
    v.onerror = () => {
      if (!this._loaded() || this._loadWhole()) return;
      // Its address may have run out
      this._forget(this._clipId(this._clip));
      this._stop();
      this._failed = true;
      this._drawPlayer();
    };
  }

  _build() {
    this._frame = true;
    this._takeOver();
    const t = (k) => esc(this._t(k));
    const btn = (act, icon, key, extra = '') => `<button data-act="${act}" title="${t(key)}" aria-label="${t(key)}"${extra}><ha-icon icon="${icon}"></ha-icon></button>`;
    this.shadowRoot.innerHTML = `<style>${DB_REC_STYLE}</style><div class="bar"></div>
      <div class="stage" tabindex="0"><div class="screen"><video playsinline preload="metadata"></video><div class="when"></div><div class="hint"></div><button class="big" data-act="play" title="${t('rec_play')}" aria-label="${t('rec_play')}"><ha-icon icon="mdi:play"></ha-icon></button></div>
      <div class="seek"><span class="pos"></span><input type="range" min="0" max="1" step="0.1" value="0" aria-label="${t('rec_position')}"><span class="len"></span></div>
      <div class="ctl">${btn('prev', 'mdi:skip-previous', 'rec_prev')}${btn('play', 'mdi:play', 'rec_play')}${btn('next', 'mdi:skip-next', 'rec_next')}${btn('sound', 'mdi:volume-high', 'rec_sound')}<button data-act="speed" title="${t('rec_speed')}"></button><button data-act="recq" hidden></button><button data-act="zoom" title="${t('rec_zoom')}"></button><span class="gap"></span>
      ${btn('fav', 'mdi:star-outline', 'rec_fav')}${btn('shot', 'mdi:camera-outline', 'rec_picture')}<a class="dl" title="${t('rec_download')}" aria-label="${t('rec_download')}"><ha-icon icon="mdi:download"></ha-icon></a>${btn('full', 'mdi:fullscreen', 'rec_fullscreen')}<button data-act="live" title="${t('rec_live')}" aria-label="${t('rec_live')}"><ha-icon icon="mdi:cctv"></ha-icon><span class="lbl">${t('rec_live')}</span></button></div></div>
      <div class="day" role="presentation"></div><div class="hours"></div><div class="strip"></div>`;
    this._video = this._q('video');
    this._drawn = {};
    this._io?.disconnect();
    this._io = undefined;
    this._seen = null;
    this._q('.bar').onchange = (ev) => ev.target.localName === 'select' && this._goDay(ev.target.value);
    this._bindVideo(this._video);
    const seek = this._q('.seek input');
    seek.oninput = () => {
      const at = Number(seek.value);
      this._ahead = this._beyond(at) ? at : null;
      if (this._ahead !== null) return;
      if (this._loaded()) this._media().currentTime = at;
      else this._show(this._clip, at);
    };
    // Let go past what is copied: played from there once it is
    seek.onchange = () => {
      const at = this._ahead;
      this._ahead = null;
      if (at !== null && at !== undefined) this._show(this._clip, at, true);
    };
    this._bindPan(this._q('.screen'));
    this._bindScrub(this._q('.day'));
  }

  _setBusy(on) {
    if (on === !!this._busy || (on && !this._loaded())) return;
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

  _draw() {
    if (!this._frame) return;
    const t = (k, v) => esc(this._t(k, v));
    const days = this._days || [];
    const trigKinds = !this._favsOn ? Object.keys(DB_REC_TRIGGER_ICONS).filter((k) => (this._clips || []).some((c) => c.triggers?.includes(k))) : [];
    if (this._trig && !trigKinds.includes(this._trig)) this._trig = '';
    const trigLabel = (k) => ({ alert: this._t('rec_alert'), person: this._t('ev_group_person'), vehicle: this._t('ev_group_vehicle'), animal: this._t('ev_group_animal'), package: this._t('obj_package') })[k] || k;
    const trigChips = trigKinds.length
      ? `<button class="chip${!this._trig ? ' on' : ''}" data-act="trig" data-trig="" aria-pressed="${!this._trig}">${t('ev_all')}</button>` +
        trigKinds.map((k) => `<button class="chip${this._trig === k ? ' on' : ''}" data-act="trig" data-trig="${k}" aria-pressed="${this._trig === k}"><ha-icon icon="${DB_REC_TRIGGER_ICONS[k]}"></ha-icon>${esc(trigLabel(k))}</button>`).join('')
      : '';
    // On a row of their own under the cameras
    const own = this._sources.length > 1;
    const kinds = trigChips ? `<span class="kinds${own ? ' own' : ''}">${trigChips}</span>` : '';
    this._set(
      '.bar',
      this._dayBar(
        days.map((d) => d.day),
        this._day,
      ) +
        (this._sources.length > 1 ? this._sources.map((s) => `<button class="chip${s.key === this._key ? ' on' : ''}" data-act="cam" data-key="${esc(s.key)}" aria-pressed="${s.key === this._key}">${esc(s.title)}</button>`).join('') : '') +
        (own ? '' : kinds) +
        '<span class="stor" hidden></span>' +
        (this._favs.length || this._favsOn ? `<button class="chip favs${this._favsOn ? ' on' : ''}" data-act="favs" aria-pressed="${!!this._favsOn}"><ha-icon icon="mdi:star"></ha-icon>${t('rec_favs')}</button>` : '') +
        (own ? kinds : ''),
    );
    this._drawStorage();
    const list = this._list();
    const none = !this._clip && !list.length;
    this._write(this._q('.stage'), 'hidden', none);
    const ribbon = !this._favsOn && list.length > 0;
    this._write(this._q('.day'), 'hidden', !ribbon);
    this._write(this._q('.hours'), 'hidden', !ribbon);
    if (ribbon) {
      const pct = (s) => ((s / DB_REC_DAY) * 100).toFixed(3);
      this._set('.day', `${list.map((c) => `<i class="${c.triggers?.length ? 'ai' : ''}" style="left:${pct(c.start)}%;width:${pct(Math.min(DB_REC_DAY, c.end ?? c.start) - c.start)}%"></i>`).join('')}<b hidden></b><span class="scrub" hidden></span>`);
      this._set('.hours', this._hours());
      this._q('.day')
        .querySelectorAll('i')
        .forEach((n, i) => {
          this._mark(n, list[i]?.id === this._clip?.id);
        });
    }
    const cells = none
      ? [{ html: `<div class="none">${this._error ? t('rec_error', { e: this._error }) : this._asking || (this._day && !this._clips) ? t('rec_loading') : this._favsOn ? t('rec_no_favs') : t(days.length ? 'rec_none' : 'rec_no_days')}</div>` }]
      : list.map((c) => {
            const when = this._favsOn ? new Date(`${c.day}T12:00:00`).toLocaleDateString(this._lang, { day: 'numeric', month: 'short' }) : c.end ? dbRecLength(c.end - c.start) : '';
            const tr = c.triggers?.length && DB_REC_TRIGGER_ICONS[c.triggers[0]] ? `<ha-icon class="tr" icon="${DB_REC_TRIGGER_ICONS[c.triggers[0]]}"></ha-icon>` : '';
            return { clip: c, html: `<button class="clip" data-act="clip" data-id="${esc(c.id)}" title="${esc([c.title, this._clock(c.start, true)].filter(Boolean).join(' · '))}"><div class="th"><ha-icon icon="mdi:play-circle-outline"></ha-icon>${tr}${this._isFav(c) ? '<ha-icon class="fv" icon="mdi:star"></ha-icon>' : ''}</div><div class="tx"><b>${esc(this._clock(c.start))}</b><span>${esc(when)}</span></div></button>` };
          });
    this._drawStrip(cells);
    this._drawPlayer();
    if (!this._asking && (this._clips || !this._day)) this._release();
  }

  _mark(el, on) {
    if (el.classList.contains('sel') !== on) el.classList.toggle('sel', on);
  }

  // Only what changes is drawn again: a recording that comes leaves the others, their pictures, the focus and the scroll
  _drawStrip(cells) {
    const host = this._q('.strip');
    const old = new Map([...host.children].map((n) => [n._html, n]));
    const nodes = cells.map(({ html, clip }) => {
      const kept = old.get(html);
      old.delete(html);
      if (kept) return kept;
      const tpl = document.createElement('template');
      tpl.innerHTML = html;
      const el = Object.assign(tpl.content.firstElementChild, { _html: html, _clip: clip });
      this._watchThumb(el);
      return el;
    });
    for (const n of old.values()) {
      this._io?.unobserve(n);
      n.remove();
    }
    let at = host.firstElementChild;
    for (const n of nodes) {
      if (n === at) at = at.nextElementSibling;
      else host.insertBefore(n, at);
      if (n._clip) this._mark(n, n._clip.id === this._clip?.id);
    }
    // Another one chosen: into view, moved no more than that takes
    const el = this._q('.clip.sel');
    if (!el || this._seen === this._clip.id || !host.clientWidth) return;
    this._seen = this._clip.id;
    const left = el.offsetLeft - host.offsetLeft;
    const right = left + el.offsetWidth - host.clientWidth;
    if (left < host.scrollLeft) host.scrollLeft = left;
    else if (right > host.scrollLeft) host.scrollLeft = right;
  }

  _list() {
    if (this._favsOn) return [...this._favs].sort((a, b) => (a.day === b.day ? a.start - b.start : a.day < b.day ? 1 : -1));
    const clips = this._clips || [];
    return this._trig ? clips.filter((c) => c.triggers?.includes(this._trig)) : clips;
  }

  // The pictures saved with the recordings, only for those on screen; the first frame of each with `thumbnails: true`, but
  // for those copied from the camera: a frame would take the whole copy, one at a time
  _watchThumb(el) {
    const clip = el._clip;
    if (typeof IntersectionObserver !== 'function' || !clip) return;
    if (!clip.image && !clip.thumbnail && (!this._options.thumbnails || dbRecCopied(clip.id))) return;
    this._io ??= new IntersectionObserver((seen) => {
      for (const s of seen) {
        if (!s.isIntersecting) continue;
        this._io.unobserve(s.target);
        this._thumb(s.target.querySelector('.th'), s.target._clip);
      }
    });
    this._io.observe(el);
  }
  async _thumb(el, clip) {
    try {
      if (clip.image || clip.thumbnail) {
        const url = await this._thumbUrl(clip);
        el.style.backgroundImage = `url("${url.replace(/["\\\n]/g, encodeURIComponent)}")`;
      } else {
        const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'metadata', src: `${await this._url(clip.id)}#t=0.5` });
        el.prepend(v);
      }
      el.querySelector('ha-icon:not(.fv):not(.tr)')?.remove();
    } catch (_e) {
      // no picture: the play icon stays
    }
  }

  // How full the camera's card is; the only thing here that follows the states of Home Assistant
  _drawStorage() {
    const el = this._q('.stor');
    const id = this._source()?.storage;
    const st = id ? this._hass?.states?.[id] : null;
    if (!el || (st === this._stored && el === this._storedEl)) return;
    this._stored = st;
    this._storedEl = el;
    const value = Number.parseFloat(st?.state);
    this._write(el, 'hidden', !Number.isFinite(value));
    if (el.hidden) return;
    const text = `${Math.round(value)}${st.attributes?.unit_of_measurement || '%'}`;
    if (el.textContent === text) return;
    el.innerHTML = `<ha-icon icon="mdi:micro-sd"></ha-icon>${esc(text)}`;
    el.title = `${this._t('rec_storage')}: ${text}`;
    el.setAttribute('aria-label', el.title);
  }

  _drawPlayer() {
    if (!this._frame || !this._clip) return;
    const v = this._media();
    const c = this._clip;
    const loaded = this._loaded();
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
    // Not taken back under the finger that drags it past what is copied
    if (this._ahead === null || this._ahead === undefined) seek.value = String(pos);
    this._set('.hint', this._failed ? `<ha-icon icon="mdi:video-off-outline"></ha-icon>${esc(this._t('rec_failed'))}` : this._busy ? `<span class="spin"></span>${esc(this._t(this._copying ? 'rec_copying' : 'rec_loading'))}` : '');
    this._write(this._q('.big'), 'hidden', playing || !!this._busy || !!this._failed);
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
    this._write(this._q('.ctl [data-act="shot"]'), 'disabled', !v.videoWidth);
    const qBtn = this._q('.ctl [data-act="recq"]');
    const hasAlt = !!dbRecAltQuality(c.id);
    if (qBtn.hidden !== !hasAlt) qBtn.hidden = !hasAlt;
    if (hasAlt) {
      const isHd = /\|(?:autotrack_)?main\|/.test(this._clipId(c));
      const qLabel = this._t(isHd ? 'hd' : 'sd');
      if (qBtn.textContent !== qLabel) qBtn.textContent = qLabel;
      qBtn.classList.toggle('on', isHd);
      this._write(qBtn, 'title', qLabel);
    }
    this._write(this._q('.dl'), 'hidden', !loaded || !!this._hls);
    const list = this._list();
    const idx = list.findIndex((x) => x.id === c.id);
    this._write(this._q('.ctl [data-act="prev"]'), 'disabled', idx <= 0);
    this._write(this._q('.ctl [data-act="next"]'), 'disabled', idx < 0 || idx >= list.length - 1);
    const cursor = this._q('.day b');
    if (cursor) {
      this._write(cursor, 'hidden', c.day !== this._day);
      this._write(cursor.style, 'left', `${Number((((c.start + pos) / DB_REC_DAY) * 100).toFixed(3))}%`);
    }
  }

  _click(ev) {
    const path = ev.composedPath();
    const day = path.find((n) => n.classList?.contains?.('day'));
    if (day && this._list().length) {
      const r = day.getBoundingClientRect();
      const hit = dbRecAt(this._list(), ((ev.clientX - r.left) / r.width) * DB_REC_DAY, (8 / r.width) * DB_REC_DAY);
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
        this._handOver();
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
      case 'prev':
      case 'next': {
        const list = this._list();
        const idx = list.findIndex((x) => x.id === this._clip?.id);
        const to = list[idx + (el.dataset.act === 'next' ? 1 : -1)];
        if (to) this._show(to);
        // The last one: its button is off, the keyboard stays with the player
        if (el.disabled) this._q('.stage').focus({ preventScroll: true });
        break;
      }
      case 'trig': {
        this._trig = el.dataset.trig || '';
        const list = this._list();
        if (list.length && !list.some((c) => c.id === this._clip?.id)) this._show(list.at(-1), 0, false);
        else this._draw();
        break;
      }
      case 'recq': {
        if (!this._clip || !dbRecAltQuality(this._clip.id)) break;
        const pos = this._loaded() ? this._media().currentTime || 0 : this._from || 0;
        this._recHd = !this._recHd;
        this._stop();
        this._from = pos;
        this._load();
        this._drawPlayer();
        break;
      }
      case 'play': {
        const m = this._media();
        if (!this._loaded()) this._load();
        else if (m.paused) this._play();
        else m.pause();
        break;
      }
      case 'sound': {
        const m = this._media();
        m.muted = !m.muted;
        this._video.muted = m.muted;
        if (this._hlsEl) this._hlsEl.muted = m.muted;
        this._drawPlayer();
        break;
      }
      case 'speed':
        this._speed = next(DB_REC_SPEEDS, this._speed);
        dbRecRate(this._media(), this._speed);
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

  // Not `_key`, the camera chosen
  _onKey(ev) {
    const target = ev.composedPath()[0];
    const tag = target?.localName || '';
    // A shortcut of the browser (Ctrl+F…) is not ours
    if (ev.ctrlKey || ev.metaKey || ev.altKey || /^(select|input|textarea)$/.test(tag) || !this._clip) return;
    if (ev.key === ' ' && !/^(button|a)$/.test(tag)) this._click({ composedPath: () => [{ dataset: { act: 'play' } }] });
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      const v = this._media();
      const loaded = this._loaded();
      const delta = ev.key === 'ArrowLeft' ? -10 : 10;
      const cur = loaded ? v.currentTime || 0 : this._from || 0;
      const next = Math.max(0, Math.min(this._length() || Infinity, cur + delta));
      if (loaded && !this._beyond(next)) v.currentTime = next;
      else this._show(this._clip, next, loaded || undefined);
    } else if (ev.key === 'm' || ev.key === 'M') this._click({ composedPath: () => [{ dataset: { act: 'sound' } }] });
    else if (ev.key === 'f' || ev.key === 'F') this._full();
    else return;
    ev.preventDefault();
  }
}
if (!customElements.get('db-recordings')) customElements.define('db-recordings', DbRecordings);
