// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------
import { porchScene } from "./scene-porch.js";
import { bannerScene, fitScene, markAt } from "./scene-banner.js";
import { CONFIRM_GUARD_MS, DEFAULT_AUTO_HIDE_SECONDS, DEFAULT_COLLAPSED, DEFAULT_HISTORY_COUNT, DEFAULT_HISTORY_HOURS, DEFAULT_REFRESH, DEFAULT_RING_SECONDS, HISTORY_REFETCH_MS, ICONS, HOLD_OPEN_MS, LIVE_LEAVE_MS, LIVE_MAX_MS, MAX_CAPTURES, OPENER_DOMAINS, OPENING_MS, PENDING_MS, PICTURE_MAX_MS, SOUND_RE } from "./constants.js";
import { BRAND_FINISH, DATA_IMGS, FINISHES, imgTag, pictureUri } from "./picture.js";
import { ago, clampInt, clock, dayLabel, defaultTtsEngine, domainOf, durationSeconds, esc, eventTime, freshUrl, intlLocale, lastOn, pct, recent, ringsFromHistory, sameDeps, startOfDay, svgIcon, t, valid } from "./helpers.js";
import { dbFillAround } from "./live-player.js";
import { findDevice, resolve, roleKey } from "./registry-based-resolution.js";
import { BANNER_STYLE, BASE_STYLE, DIALOG_STYLE, FOCUS_SELECTOR, FULL_STYLE, MINI_STYLE, focusKey, isNight, isOutside, textWidth, watchOutside } from "./styles.js";

export const _dbUid = 0;

export class DoorbellBase extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._html = "";
    this._captures = [];
    this._stamp = 0;
    // No rewrite of the card between a press and its click: Home Assistant updates the card several times a second,
    // and a rewrite under the pointer replaces the element pressed, so that the click lands on the card itself and
    // does nothing. The update held back is drawn once released: by the click (registered before the card's own
    // handler, which renders at once), else right after the release.
    this._onPress = () => {
      this._byPointer = true;
      this._pressing = true;
      window.addEventListener("pointerup", this._onPressEnd, true);
      window.addEventListener("pointercancel", this._onPressEnd, true);
    };
    this._onPressEnd = () => {
      window.removeEventListener("pointerup", this._onPressEnd, true);
      window.removeEventListener("pointercancel", this._onPressEnd, true);
      setTimeout(() => {
        this._pressing = false;
        if (this._dirty) this._update();
      }, 0);
    };
    this._onPressClick = (ev) => {
      if (ev.detail === 0) this._byPointer = false;
      this._pressing = false;
    };
    this.shadowRoot.addEventListener("pointerdown", this._onPress);
    this.shadowRoot.addEventListener("click", this._onPressClick);
    // From the keyboard, the focus is kept across rewrites (with the pointer it would draw the focus ring).
    this.shadowRoot.addEventListener("keydown", () => {
      this._byPointer = false;
    });
    this.shadowRoot.addEventListener("click", (ev) => this._onClick(ev));
    // Enter / Space on an element with the button role acts as a click, as on a <button>.
    this.shadowRoot.addEventListener("keydown", (ev) => {
      if ((ev.key !== "Enter" && ev.key !== " ") || ev.target?.getAttribute?.("role") !== "button") return;
      ev.preventDefault();
      ev.target.click();
    });
    // "Hold to talk" / "Hold to open" on the live view (#35): pressed with the pointer, or Enter / Space held down.
    this._onHoldEnd = () => this._holdEnd();
    this.shadowRoot.addEventListener("pointerdown", (ev) => this._holdStart(ev));
    this.shadowRoot.addEventListener("keydown", (ev) => {
      if ((ev.key === "Enter" || ev.key === " ") && !ev.repeat) this._holdStart(ev);
    });
    this.shadowRoot.addEventListener("keyup", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") this._holdEnd();
    });
    this.shadowRoot.addEventListener("contextmenu", (ev) => {
      if (ev.composedPath().some((n) => n.classList?.contains("hold"))) ev.preventDefault();
    });
    // Escape closes the popup (as Cancel), listened on the window while it is open.
    this._onKey = (ev) => {
      if (ev.key !== "Escape" || !this._popup) return;
      ev.stopPropagation();
      this._closePopup();
    };
  }

  // Home Assistant pushes a new hass on every state change of the instance: the card is only redrawn when
  // something it shows changed (see _deps).
  set hass(hass) {
    this._hass = hass;
    this._watchRing();
    this._syncAutoHide();
    const deps = this._deps();
    if (deps && sameDeps(this._lastDeps, deps)) return;
    this._lastDeps = deps;
    this._update();
  }

  get hass() {
    return this._hass;
  }

  // What a render reads: the registries, the language, the state objects of the device's entities, and the texts
  // that move with time ("5 minutes ago", ringing for 30 s).
  _deps() {
    const h = this._hass;
    if (!h || !this._config) return null;
    const { dev } = findDevice(h, this._config);
    if (!dev) return null;
    const ids = [...Object.values(dev.roles), this._config.tts_entity];
    const last = this._lastVisit(dev);
    return [
      h.entities,
      h.devices,
      h.language,
      h.locale,
      h.themes?.darkMode,
      this._history,
      this._captures.length,
      this._ringing(dev),
      last ? ago(this._locale(), last.ms) : "",
      ...ids.map((id) => h.states[id]),
    ];
  }

  connectedCallback() {
    // A click elsewhere on the page folds the sections back to their defaults and closes the popup.
    this._outside ??= watchOutside(
      (ev) => isOutside(this, ev),
      () => {
        if (!this._toggled?.size && !this._popup && !this._liveFor) return;
        this._toggled = new Map();
        // The live view opened by a tap goes back to the snapshot.
        if (this._liveFor) this._setLive(null, false);
        if (this._popup) this._closePopup();
        else this._update();
      },
    );
    this._outside.on();
    // A new width (or the web font loaded): the status pill is fitted again, in the next frame.
    if (typeof ResizeObserver === "function") {
      this._pillResize ??= new ResizeObserver((entries) => {
        // The exact width: a CSS breakpoint crossed by a fraction of a pixel changes the header too.
        const w = entries.at(-1).contentRect.width;
        if (w === this._pillWidth) return;
        this._pillWidth = w;
        cancelAnimationFrame(this._pillFrame);
        this._pillFrame = requestAnimationFrame(() => this._fitPill());
      });
      this._pillResize.observe(this);
    }
    document.fonts?.ready?.then(() => this._fitPill());
    if (this._popup) window.addEventListener("keydown", this._onKey);
    this._onVisibility ??= () => this._syncCamera();
    document.addEventListener("visibilitychange", this._onVisibility);
    if (typeof IntersectionObserver === "function") {
      this._observer ??= new IntersectionObserver((entries) => {
        const out = !entries.at(-1).isIntersecting;
        clearTimeout(this._leaveTimer);
        // Out of sight, nobody holds the button any more; the stream waits a little for the card to come back.
        if (out) this._holdEnd();
        const set = () => {
          this._offscreen = out;
          this._syncCamera();
        };
        if (out && this._stream) this._leaveTimer = setTimeout(set, LIVE_LEAVE_MS);
        else set();
      });
      this._observer.observe(this);
    }
    // Relative times move on their own: re-checked every 30 s; the snapshot is refreshed every refresh_interval.
    clearInterval(this._tick);
    this._tick = setInterval(() => {
      if (!this._hass) return;
      this.hass = this._hass;
      // The recorder's history is read again every 10 minutes (HISTORY_REFETCH_MS).
      this._loadHistory();
    }, 30000);
    this._startRefresh();
    if (this._hass) this._loadHistory();
    this._syncAutoHide();
    // Back on the page after leaving it: rendered again in its default state.
    if (this._hass && this._config) this._update();
  }

  disconnectedCallback() {
    this._pillResize?.disconnect();
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(this._pillFrame);
    this._pillWidth = null;
    this._pressing = this._dirty = false;
    window.removeEventListener("pointerup", this._onPressEnd, true);
    window.removeEventListener("pointercancel", this._onPressEnd, true);
    clearInterval(this._tick);
    clearInterval(this._refresh);
    clearTimeout(this._ringTimer);
    clearTimeout(this._pendingTimer);
    clearTimeout(this._openingTimer);
    clearTimeout(this._autoHideTimer);
    this._opening = 0;
    this._ringTimerFor = undefined;
    this._tick = this._refresh = null;
    this._outside?.off();
    document.removeEventListener("visibilitychange", this._onVisibility);
    // Left (another dashboard view, a conditional card hidden): back to the defaults, so that the card does not come
    // back unfolded or with its popup open.
    this._toggled = new Map();
    this._popup = null;
    window.removeEventListener("keydown", this._onKey);
    this._observer?.disconnect();
    this._holdEnd();
    this._stopTalk();
    clearTimeout(this._liveTimer);
    clearTimeout(this._leaveTimer);
    this._liveFor = null;
    this._dropStream();
  }

  setConfig(config) {
    if (!config) throw new Error("Invalid configuration");
    if (config.messages !== undefined && !Array.isArray(config.messages)) throw new Error("messages must be a list");
    this._config = { ...config };
    this.toggleAttribute?.("hide-title", config.show_title === false);
    this.toggleAttribute?.("hide-subtitle", config.show_subtitle === false);
    this._html = "";
    this._lastDeps = null;
    this._history = undefined;
    this._historyFor = undefined;
    // Another device may be shown: the rings seen live start again (their snapshots free their memory).
    for (const old of this._captures || []) {
      old.dropped = true;
      if (old.url?.startsWith("blob:")) URL.revokeObjectURL(old.url);
    }
    this._captures = [];
    this._seenRing = undefined;
    this._eventOn = false;
    this._eventOffAt = undefined;
    // `auto_hide_cooldown` / `cooldown` (#38): the names asked in the issue, kept as aliases of `auto_hide_duration`.
    if (this._config.auto_hide_duration === undefined)
      this._config.auto_hide_duration = this._config.auto_hide_cooldown ?? this._config.cooldown;
    // Hidden by auto_hide, the card stays in the page (Home Assistant would detach it otherwise), to show again.
    this.connectedWhileHidden = config.auto_hide === true;
    this._startRefresh();
    this._syncAutoHide();
    this._update();
  }

  // Set by Lovelace while the dashboard is edited (editMode) and in the card editor's preview (preview): a card
  // hidden by auto_hide shows there, so that it can still be edited.
  set editMode(value) {
    this._editMode = !!value;
    this._syncAutoHide();
  }

  get editMode() {
    return this._editMode;
  }

  set preview(value) {
    this._preview = !!value;
    this._syncAutoHide();
  }

  get preview() {
    return this._preview;
  }

  // ---- auto_hide (#38) ---------------------------------------------------

  _autoHideSeconds() {
    return durationSeconds(this._config.auto_hide_duration, DEFAULT_AUTO_HIDE_SECONDS, 0, 3600);
  }

  // When the last ring, motion or person ended (ms, -Infinity when none), Infinity while one is still on: a
  // binary_sensor while it is on (its end is the time the card saw it turn off), a ring the card saw for
  // ring_duration, an event entity's event for ring_duration after it.
  _eventEnd(dev) {
    const r = dev.roles;
    const now = Date.now();
    const ring = this._ringSeconds() * 1000;
    const ends = [this._eventOffAt ?? -Infinity];
    let on = false;
    for (const id of [r.doorbell, r.motion, r.person]) {
      const s = this._s(id);
      if (!s) continue;
      if (domainOf(id) === "event") {
        const at = eventTime(s);
        // A minute ahead allowed, as for the ringing (the device's clock may run a little fast).
        if (at !== null && at - now < 60000) ends.push(at + ring);
      } else if (s.state === "on") on = true;
    }
    if (r.doorbell && domainOf(r.doorbell) !== "event" && Number.isFinite(this._captures[0]?.ms)) ends.push(this._captures[0].ms + ring);
    if (on) this._eventOn = true;
    else if (this._eventOn) {
      this._eventOn = false;
      this._eventOffAt = now;
      ends.push(now);
    }
    return on ? Infinity : Math.max(...ends);
  }

  // Never hidden while the dashboard is edited, in the card editor's preview or in the card picker.
  _canAutoHide() {
    return this._config?.auto_hide === true && !this._editMode && !this._preview && this.getRootNode?.()?.host?.localName !== "hui-card-picker";
  }

  // auto_hide: the card is hidden at rest, shown on a ring, a motion or a person, and kept shown for
  // auto_hide_duration after the last one ended (started again by a new one).
  _syncAutoHide() {
    clearTimeout(this._autoHideTimer);
    this._autoHideTimer = null;
    if (!this._config || !this._hass) return;
    const { dev } = findDevice(this._hass, this._config);
    let hide = false;
    if (dev && this._config.auto_hide === true) {
      const until = this._eventEnd(dev) + this._autoHideSeconds() * 1000;
      const left = until - Date.now();
      hide = left <= 0 && this._canAutoHide();
      if (left > 0 && Number.isFinite(left)) this._autoHideTimer = setTimeout(() => this._syncAutoHide(), left + 50);
    }
    this._setHidden(hide);
  }

  // Hides the host and tells Lovelace (card-visibility-changed): hui-card reads the `hidden` property and drops the
  // card's slot in a sections view, so that no empty space is left.
  _setHidden(hidden) {
    if (!!this._autoHidden === hidden) return;
    this._autoHidden = hidden;
    if (this.style) this.style.display = hidden ? "none" : "";
    this.hidden = hidden;
    if (hidden) this._onAutoHidden();
    this.dispatchEvent(new CustomEvent("card-visibility-changed", { detail: { value: !hidden }, bubbles: true, composed: true }));
    this._syncCamera();
  }

  // Gone from the dashboard: back to the defaults, as when the card leaves the page (popup closed, live view and
  // microphone stopped, sections folded back).
  _onAutoHidden() {
    this._toggled = new Map();
    if (this._popup) this._closePopup();
    if (this._liveFor) this._setLive(null, false);
    this._holdEnd();
    this._stopTalk();
  }

  _t(key, vars) {
    return t(this._hass, this._config, key, vars);
  }

  _locale() {
    return intlLocale(this._hass, this._config);
  }

  _s(id) {
    return id ? this._hass?.states?.[id] : undefined;
  }

  _ringSeconds() {
    return clampInt(this._config.ring_duration, DEFAULT_RING_SECONDS, 5, 600);
  }

  // Service call whose failure Home Assistant already reports (toast): handled here so that it does not end up as
  // "Uncaught (in promise)". `onError` undoes what the card showed meanwhile.
  _call(domain, service, data, onError) {
    return Promise.resolve(this._hass.callService(domain, service, data)).catch(() => onError?.());
  }

  // ---- State -------------------------------------------------------------

  // Ringing: the event entity's last ring is younger than ring_duration; a binary_sensor while it is on, and for
  // ring_duration after the card saw it turn on (Reolink's visitor sensor is on for a few seconds only).
  _ringing(dev) {
    const s = this._s(dev.roles.doorbell);
    if (!s) return false;
    if (domainOf(s.entity_id) === "event") {
      return recent(eventTime(s), this._ringSeconds());
    }
    return s.state === "on" || (s.state === "off" && recent(this._captures[0]?.ms ?? null, this._ringSeconds()));
  }

  // Motion or person seen now (a binary_sensor on, or an event of the last ring_duration seconds).
  _detected(id) {
    const s = this._s(id);
    if (!s) return false;
    if (domainOf(id) === "event") {
      return recent(eventTime(s), this._ringSeconds());
    }
    return s.state === "on";
  }

  _offline(dev) {
    const ids = [dev.roles.doorbell, dev.roles.camera].filter(Boolean);
    return ids.length > 0 && ids.every((id) => !this._s(id) || this._s(id).state === "unavailable");
  }

  // { key, cls, text, entity } of the device: offline, ringing, person, motion, door open, idle.
  _status(dev) {
    const r = dev.roles;
    const st = (key, cls, entity) => ({ key, cls, text: this._t(`st_${key}`), entity });
    if (this._offline(dev)) return st("offline", "crit", r.doorbell || r.camera);
    if (this._ringing(dev)) return st("ringing", "ringing", r.doorbell);
    if (this._detected(r.person)) return st("person", "active", r.person);
    if (this._detected(r.motion)) return st("motion", "active", r.motion);
    const lock = this._s(r.opener);
    if (domainOf(r.opener) === "lock" && ["unlocked", "open", "opening", "unlocking"].includes(lock?.state)) return st("unlocked", "warn", r.opener);
    return st("idle", "ok", r.doorbell || r.camera);
  }

  // Last visit: the last ring, else the last person, else the last motion. { ms, kind, entity }
  _lastVisit(dev) {
    const r = dev.roles;
    const ring = [lastOn(this._s(r.doorbell)), this._history?.[0], this._captures[0]?.ms].filter(Number.isFinite);
    if (ring.length) return { ms: Math.max(...ring), kind: "ring", entity: r.doorbell };
    const person = lastOn(this._s(r.person));
    if (person) return { ms: person, kind: "person", entity: r.person };
    const motion = lastOn(this._s(r.motion));
    if (motion) return { ms: motion, kind: "motion", entity: r.motion };
    return null;
  }

  // Ring times shown in the history: the recorder's, with the rings seen live since (newest first).
  _rings(dev) {
    const all = new Set([...(this._history || []), ...this._captures.map((c) => c.ms)]);
    const now = lastOn(this._s(dev.roles.doorbell));
    if (now) all.add(now);
    return [...all].sort((a, b) => b - a);
  }

  // A new ring (an event entity's new timestamp, a binary_sensor turning on): the card takes a snapshot of the
  // camera for the history, and redraws once the ringing time is over.
  _watchRing() {
    if (!this._hass || !this._config) return;
    const { dev } = findDevice(this._hass, this._config);
    if (!dev?.roles.doorbell) return;
    const at = lastOn(this._s(dev.roles.doorbell));
    const key = `${dev.roles.doorbell}|${at}`;
    if (this._seenRing === undefined) {
      // First look: a ring from before the card was shown is not a new one.
      this._seenRing = key;
    } else if (at && key !== this._seenRing) {
      this._seenRing = key;
      // An old timestamp coming back (the entity was unavailable, Home Assistant restarted) is not a new ring.
      if (recent(at, this._ringSeconds())) this._capture(dev, at);
    }
    // Once per ring: the redraw at the end of the ringing time does not schedule another one.
    if (at && this._ringTimerFor !== key) {
      clearTimeout(this._ringTimer);
      this._ringTimerFor = key;
      const left = at + this._ringSeconds() * 1000 - Date.now();
      if (left > 0) this._ringTimer = setTimeout(() => this._hass && (this.hass = this._hass), left + 50);
    }
  }

  // Snapshot of the camera at the time of a ring, kept in memory (object URL) for the history and the last visitor.
  _capture(dev, ms) {
    const url = this._s(dev.roles.camera)?.attributes?.entity_picture;
    const entry = { ms, url: url && String(url).startsWith("data:") ? url : null };
    this._captures = [entry, ...this._captures];
    // The snapshots that drop out of the list free their memory.
    for (const old of this._captures.splice(MAX_CAPTURES)) {
      old.dropped = true;
      if (old.url?.startsWith("blob:")) URL.revokeObjectURL(old.url);
    }
    if (url && !entry.url && typeof fetch === "function") {
      Promise.resolve(fetch(freshUrl(url, Date.now())))
        .then((res) => (res.ok ? res.blob() : null))
        .then((blob) => {
          if (!blob || entry.dropped || typeof URL?.createObjectURL !== "function") return;
          entry.url = URL.createObjectURL(blob);
          this._lastDeps = null;
          this._update();
        })
        .catch(() => {});
    }
    this._lastDeps = null;
  }

  // Ring history from the recorder: once, then again after a while (rings seen live are added meanwhile).
  _loadHistory() {
    const h = this._hass;
    if (!h?.callWS || !this._config || this._config.show_history === false) return;
    const { dev } = findDevice(h, this._config);
    const id = dev?.roles.doorbell;
    if (!id) return;
    const hours = clampInt(this._config.history_hours, DEFAULT_HISTORY_HOURS, 1, 24 * 30);
    const key = `${id}|${hours}`;
    if (this._historyFor === key && Date.now() - (this._historyAt || 0) < HISTORY_REFETCH_MS) return;
    this._historyFor = key;
    this._historyAt = Date.now();
    const since = Date.now() - hours * 3600000;
    // An event entity's rows keep their attributes: its event type tells a ring from another event.
    const event = domainOf(id) === "event";
    Promise.resolve(
      h.callWS({
        type: "history/history_during_period",
        start_time: new Date(since).toISOString(),
        entity_ids: [id],
        minimal_response: !event,
        no_attributes: !event,
        significant_changes_only: false,
      }),
    )
      .then((res) => {
        if (this._historyFor !== key) return;
        this._history = ringsFromHistory(id, res?.[id], since, this._s(id)?.attributes?.event_types);
        this._update();
      })
      .catch(() => {
        if (this._historyFor !== key) return;
        this._history = [];
        this._update();
      });
  }

  // ---- Rendering ---------------------------------------------------------

  // The status pill goes on the title row, right after the title, only when the whole title and the pill's whole
  // label fit there; otherwise it takes its own line under the subtitle (.pill-below) and the title keeps its row
  // (cut only when it does not fit alone). The subtitle then keeps one line (its whole text in its tooltip), and when
  // the block still runs out of the banner or into its ground strip, or the label does not fit its own line, the pill
  // keeps its dot alone (.pill-dot, the label in its tooltip and aria-label). Measured after each render and on each
  // new width, never by a fixed width, so that every language fits.
  _fitPill() {
    for (const t of this.shadowRoot?.querySelectorAll?.(".titles") || []) {
      const chips = [...t.querySelectorAll(".chip")];
      if (!chips[0]?.getBoundingClientRect) continue;
      t.classList.remove("pill-below", "pill-dot");
      const sub = t.querySelector(".sub");
      sub?.removeAttribute("title");
      if (!chips[0].querySelector(".chip-text")?.getClientRects().length) continue;
      const avail = t.getBoundingClientRect().width;
      const gap = parseFloat(getComputedStyle(chips[0].parentElement).columnGap) || 0;
      const widths = chips.map((c) => {
        const cs = getComputedStyle(c);
        return c.getBoundingClientRect().width + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0);
      });
      if (textWidth(t.querySelector(".name")) + widths.reduce((w, c) => w + gap + c, 0) <= avail + 0.01) continue;
      t.classList.add("pill-below");
      if (sub && sub.scrollWidth > sub.clientWidth) sub.title = sub.textContent.trim();
      const banner = t.closest(".db-banner");
      const box = banner?.getBoundingClientRect();
      const floor = box && box.bottom - 10; // the 10 px strip
      const r = t.getBoundingClientRect();
      const out = box && (r.top < box.top - 0.5 || r.bottom > floor + 0.5);
      const room = avail;
      if (out || widths.some((w) => w > room + 0.01)) t.classList.add("pill-dot");
    }
    fitScene(this.shadowRoot, ".db-text :is(.name, .sub, .chip)", 0.4);
  }

  _update() {
    if (!this._hass || !this._config) return;
    // Held back under a press (see the constructor): drawn once released.
    if (this._pressing) {
      this._dirty = true;
      return;
    }
    this._dirty = false;
    if (this._historyFor === undefined) this._loadHistory();
    let html = this._render();
    if (this._popup) html = html.replace(/<ha-card>([\s\S]*)<\/ha-card>\s*$/, (_, inner) => `<ha-card class="dialog-open">${inner}${this._popupHtml()}</ha-card>`);
    if (html !== this._html) {
      const kept = this._popup || this._byPointer ? null : this._focusedSpot();
      this._html = html;
      // The live stream stays in the page while the rest is drawn again around it.
      if (!(this._stream?.parentNode && dbFillAround(this.shadowRoot, html, this._stream))) this.shadowRoot.innerHTML = html;
      this._fitPill();
      this._placeImages();
      this._placeCamera();
      if (kept) this._restoreFocus(kept);
      // The dialog itself takes the focus (Tab reaches its buttons): Enter can never open the door or send a message by mistake.
      if (this._popup) this.shadowRoot.querySelector(".modal")?.focus({ preventScroll: true });
    }
    this._syncCamera();
  }

  _focusedSpot() {
    const el = this.shadowRoot.activeElement;
    if (!el?.dataset) return null;
    const key = focusKey(el);
    if (!key) return null;
    const index = this._focusables(key).indexOf(el);
    return index < 0 ? null : { key, index };
  }

  _focusables(key) {
    return [...this.shadowRoot.querySelectorAll(FOCUS_SELECTOR)].filter((n) => focusKey(n) === key);
  }

  _restoreFocus({ key, index }) {
    this._focusables(key)[index]?.focus({ preventScroll: true });
  }

  _errorCard(key) {
    return `<style>${BASE_STYLE}</style><ha-card><div class="warning">${esc(key === "unknown_device" ? `${this._t(key)}: ${this._config.device}` : this._t(key))}</div></ha-card>`;
  }

  _subtitle(dev) {
    return [dev.brand || dev.integration, dev.model].filter(Boolean).join(" · ");
  }

  // The illustrated header (the default), else the classic one (`illustration: false`).
  _illustrated() {
    return this._config.illustration !== false;
  }

  _header(dev, status, sub) {
    if (this._illustrated()) return this._banner(dev, status, sub);
    return `
      <div class="header">
        ${this._headIcon(status)}
        ${this._titles(dev, status, sub)}
        ${this._zoomButton()}
      </div>`;
  }

  // The round icon: its color always follows the state (gray when idle, the accent while ringing, blue on a
  // detection, amber when the door is unlocked, red when offline).
  _headIcon(status) {
    return `<span class="type-icon ${this._stateCls(status)}">${svgIcon(status.key === "ringing" ? ICONS.bell_ring : ICONS.doorbell)}</span>`;
  }

  // The color of the round icon and of the status pill: gray when idle, else the state's.
  _stateCls(status) {
    return status.key === "idle" ? "idle" : status.cls;
  }

  // The status pill: on the title line, right after the title, or on a line of its own under the subtitle (see
  // _fitPill); at ≤ 200 px only its dot stays (text in title/aria-label).
  _chip(status) {
    return `<span class="chip clickable ${this._stateCls(status)}" role="button" tabindex="0" data-entity="${esc(status.entity || "")}" title="${esc(status.text)}" aria-label="${esc(status.text)}"><span class="dot"></span><span class="chip-text">${esc(status.text)}</span></span>`;
  }

  _titles(dev, status, sub) {
    return `<div class="titles">
          <div class="title-row">
            <div class="name">${esc(this._config.title || dev.name)}</div>
            ${this._chip(status)}
          </div>
          ${sub ? `<div class="sub">${esc(sub)}</div>` : ""}
        </div>`;
  }

  // The front of the house, the doorbell large in front of it (the card's own picture, animated by the state), the
  // title on the wall at the left. Night: the dark theme, or forced by `illustration_theme`.
  _banner(dev, status, sub) {
    const night = isNight(this._hass, this._config);
    const src = this._pictureSrc(dev, status);
    const target = dev.roles.doorbell || dev.roles.camera || "";
    const device = src
      ? `<div class="db-device clickable${this._config.image && this._config.image !== "auto" ? " own" : ""}" style="${markAt(334, 39)}" role="button" tabindex="0" data-entity="${esc(target)}" aria-label="${esc(this._config.title || dev.name)}">${imgTag(src, 'alt=""')}</div>`
      : "";
    const look = { state: ["ringing", "motion", "person"].includes(status.key) ? status.key : "", device: !!src };
    return `
      <div class="db-banner${night ? " night" : ""}${status.key === "ringing" ? " ring" : ""}">
        ${bannerScene({ night, state: look, draw: (k) => porchScene(k, look), marks: device })}
        <div class="db-text">${this._headIcon(status)}${this._titles(dev, status, sub)}</div>
        ${this._zoomButton()}
      </div>`;
  }

  _styles() {
    return this._illustrated() ? BANNER_STYLE : "";
  }

  _zoomButton() {
    return "";
  }

  // Drawn doorbell (`image: auto`), colored by the state and animated while it rings or sees someone; `none`, or
  // the URL of a picture of your own.
  _pictureSrc(dev, status) {
    const img = this._config.image ?? "auto";
    if (img === "none") return "";
    const anim = status.key === "ringing" ? "ringing" : status.key === "motion" || status.key === "person" ? status.key : "";
    const finish = FINISHES[this._config.color] ? this._config.color : BRAND_FINISH[dev.platform] || "dark";
    return img === "auto" ? pictureUri(finish, status.cls, anim) : img;
  }

  // Below the classic header only: the illustrated header already shows the doorbell.
  _picture(dev, status) {
    if (this._illustrated()) return "";
    const src = this._pictureSrc(dev, status);
    if (!src) return "";
    const target = dev.roles.doorbell || dev.roles.camera || "";
    return `<div class="picture clickable" role="button" tabindex="0" data-entity="${esc(target)}" aria-label="${esc(this._config.title || dev.name)}">${imgTag(src, 'alt=""')}</div>`;
  }

  // Moves the inlined pictures kept from the previous render into the new one, or gives them their src once.
  _placeImages() {
    const kept = this._imgNodes || new Map();
    this._imgNodes = new Map();
    for (const img of this.shadowRoot.querySelectorAll?.("img[data-img]") || []) {
      const key = img.dataset.img;
      const old = kept.get(key);
      if (old) {
        kept.delete(key);
        img.replaceWith(old);
        this._imgNodes.set(key, old);
      } else {
        img.src = DATA_IMGS[key];
        this._imgNodes.set(key, img);
      }
    }
  }

  // Camera picture: a persistent <img> (or live stream element) moved into every render, see _placeCamera.
  _cameraSlot(dev) {
    const s = this._s(dev.roles.camera);
    if (!valid(s) && !s?.attributes?.entity_picture) return `<div class="none">${svgIcon(ICONS.video_off)}<span>${esc(this._t("camera_unavailable"))}</span></div>`;
    const live = this._liveView(dev);
    return live ? `<div class="stream" data-stream="${esc(dev.roles.camera)}"></div>` : `<img data-cam="${esc(dev.roles.camera)}" alt="${esc(s.attributes?.friendly_name || "")}">`;
  }

  _liveView(dev) {
    if (!dev.roles.camera) return false;
    if (!customElements.get("ha-camera-stream")) {
      // Always live, and no other card loaded Home Assistant's player yet: the snapshot until it is there.
      if (this._config.camera_view === "live")
        this._loadPlayer ??= this._ensurePlayer(dev.roles.camera).then((ok) => {
          if (!ok) return;
          this._lastDeps = null;
          this._update();
        });
      return false;
    }
    return this._config.camera_view === "live" || this._liveFor === dev.roles.camera;
  }

  // A tap on the snapshot opens the live view (#35), unless the camera is always live or `live_on_tap: false`.
  _tapLive(dev) {
    return this._config.camera_view !== "live" && this._config.live_on_tap !== false && valid(this._s(dev.roles.camera));
  }

  // The live view, opened (or closed) by a tap on the camera: back to the snapshot after LIVE_MAX_MS, a click
  // elsewhere on the page, or another tap. Home Assistant's player is loaded first when no card loaded it yet;
  // without it, the camera's dialog opens as before.
  async _setLive(dev, on) {
    clearTimeout(this._liveTimer);
    if (on) {
      const id = dev.roles.camera;
      if (!(await this._ensurePlayer(id))) return this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: id }, bubbles: true, composed: true }));
      this._liveFor = id;
      this._liveTimer = setTimeout(() => this._setLive(null, false), LIVE_MAX_MS);
    } else {
      this._holdEnd();
      this._stopTalk();
      this._liveFor = null;
    }
    this._lastDeps = null;
    this._update();
  }

  async _ensurePlayer(id) {
    if (customElements.get("ha-camera-stream")) return true;
    try {
      const helpers = await window.loadCardHelpers?.();
      helpers?.createCardElement?.({ type: "picture-entity", entity: id, camera_view: "live" });
    } catch {
      // No helpers: the dialog opens instead.
    }
    return Promise.race([customElements.whenDefined("ha-camera-stream").then(() => true), new Promise((r) => setTimeout(() => r(false), 2000))]);
  }

  // Home Assistant's own two-way audio (#35): its player has a microphone and the camera says it can take one over
  // WebRTC (camera/capabilities), on an HTTPS page. Asked once per camera, the button shows only then.
  async _checkTalk(id) {
    if (this._talkFor === id) return;
    this._talkFor = id;
    this._talkOk = false;
    // The player that plays WebRTC alone, else Home Assistant's whole one.
    const Player = customElements.get("ha-web-rtc-player") || customElements.get("ha-camera-stream");
    if (typeof Player?.prototype?.toggleMicrophone !== "function" || !window.isSecureContext) return;
    let cap = null;
    try {
      cap = await Promise.race([this._hass.callWS({ type: "camera/capabilities", entity_id: id }), new Promise((r) => setTimeout(() => r(null), 2500))]);
    } catch {
      cap = null;
    }
    if (this._talkFor !== id) return;
    this._talkOk = cap?.two_way_audio === true && (cap.frontend_stream_types || []).includes("web_rtc");
    if (!this._talkOk) return;
    this._lastDeps = null;
    this._update();
  }

  _micOn() {
    const st = this._mic?.microphoneState;
    return st === "on" || st === "connecting";
  }

  _startTalk() {
    if (typeof this._stream?.toggleMicrophone !== "function" || this._micOn()) return;
    this._stream.toggleMicrophone().catch(() => this._holdEnd());
  }

  _stopTalk() {
    if (this._micOn()) this._mic.toggleMicrophone().catch(() => {});
  }

  _holdStart(ev) {
    const el = ev.composedPath().find((n) => n.classList?.contains("hold"));
    if (!el || this._hold || el.classList.contains("disabled") || (ev.type === "pointerdown" && ev.button)) return;
    const { dev } = findDevice(this._hass, this._config);
    if (!dev) return;
    ev.preventDefault();
    const kind = el.dataset.action;
    const key = ev.type === "keydown";
    this._hold = { kind, el, key };
    // Under a key held down, the updates wait as under a press (see the constructor): the ring keeps filling.
    if (key) this._pressing = true;
    window.addEventListener("pointerup", this._onHoldEnd, true);
    window.addEventListener("pointercancel", this._onHoldEnd, true);
    window.addEventListener("blur", this._onHoldEnd);
    el.classList.add("held");
    if (kind === "talk") return this._startTalk();
    this._hold.timer = setTimeout(() => {
      this._holdEnd();
      // Held long enough: the door opens without the confirmation (a lock asking for a code opens its own dialog).
      if (this._needsCode(dev)) return this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: this._opener(dev) }, bubbles: true, composed: true }));
      this._open(dev);
    }, HOLD_OPEN_MS);
  }

  _holdEnd() {
    const h = this._hold;
    if (!h) return;
    this._hold = null;
    clearTimeout(h.timer);
    h.el.classList.remove("held");
    window.removeEventListener("pointerup", this._onHoldEnd, true);
    window.removeEventListener("pointercancel", this._onHoldEnd, true);
    window.removeEventListener("blur", this._onHoldEnd);
    if (h.kind === "talk") this._stopTalk();
    if (h.key) {
      this._pressing = false;
      if (this._dirty) this._update();
    }
  }

  // The live view's two buttons, on the picture: "Hold to talk" (when the camera can take the microphone) and
  // "Hold to open" (the door's opener, held HOLD_OPEN_MS).
  _liveControls(dev) {
    const out = [];
    const id = dev.roles.camera;
    if (this._talkOk && this._talkFor === id && this._stream?.canTalk !== false) {
      const on = this._mic?.microphoneState === "on";
      out.push(`<button class="glass hold talk${on ? " on" : ""}" data-action="talk" aria-pressed="${on}">${svgIcon(ICONS.microphone)}<span>${esc(this._t("hold_talk"))}</span></button>`);
    }
    const opener = this._opener(dev);
    if (opener && this._config.show_actions !== false) {
      const s = this._s(opener);
      const busy = Date.now() - (this._opening || 0) < OPENING_MS;
      const off = !s || s.state === "unavailable";
      out.push(
        `<button class="glass hold open${busy ? " busy" : ""}${off ? " disabled" : ""}" data-action="hold_open" style="--hold:${HOLD_OPEN_MS}ms"${off ? ' aria-disabled="true"' : ""}>${svgIcon(domainOf(opener) === "lock" ? ICONS.lock_open : ICONS.door_open)}<span>${esc(this._t("hold_open"))}</span></button>`,
      );
    }
    return out.length ? `<div class="live-controls">${out.join("")}</div>` : "";
  }

  // The <img> outlives the renders: a new node has no picture until it has loaded, which would flash the preview.
  _placeCamera() {
    const kept = this._camNodes || new Map();
    this._camNodes = new Map();
    for (const img of this.shadowRoot.querySelectorAll?.("img[data-cam]") || []) {
      const key = `${img.dataset.cam}|${img.className}`;
      const old = kept.get(key);
      if (old) {
        old.alt = img.alt;
        img.replaceWith(old);
        this._camNodes.set(key, old);
      } else this._camNodes.set(key, img);
    }
  }

  // The live player in its place, with the latest state of the camera; a new one after it was dropped.
  _syncStream(slot) {
    const id = slot.dataset.stream;
    if (!this._stream) {
      this._stream = document.createElement("db-camera-stream");
      // Home Assistant's player tells the microphone's state (off, connecting, on, denied): the button follows it,
      // and a microphone left on without a hold (a late permission) is turned off.
      this._stream.addEventListener("microphone-changed", (ev) => {
        const src = ev.composedPath()[0];
        if (typeof src?.toggleMicrophone !== "function") return;
        this._mic = src;
        if (this._hold?.kind !== "talk" && this._micOn()) this._stopTalk();
        const on = src.microphoneState === "on";
        const btn = this.shadowRoot.querySelector('[data-action="talk"]');
        btn?.classList.toggle("on", on);
        btn?.setAttribute("aria-pressed", String(on));
      });
      // WebRTC or HLS: the talk button comes and goes with the player that can take the microphone.
      this._stream.addEventListener("db-player", () => {
        this._lastDeps = null;
        clearTimeout(this._playerTimer);
        this._playerTimer = setTimeout(() => this._update(), 0);
      });
    }
    // Opened by a tap, the live view has its sound (to hear the visitor); always live, it stays muted.
    this._stream.muted = this._liveFor !== id;
    this._stream.fitMode = "cover";
    this._stream.hass = this._hass;
    this._stream.stateObj = this._s(id);
    if (this._stream.parentNode !== slot) slot.appendChild(this._stream);
    this._checkTalk(id);
  }

  _dropStream() {
    if (!this._stream) return;
    this._holdEnd();
    this._stopTalk();
    this._stream.remove();
    this._stream = this._mic = null;
  }

  // Gives each camera <img> the camera's latest picture: loaded aside and swapped once decoded, so that the
  // preview never goes blank between two snapshots. Nothing is loaded while the card is hidden.
  _syncCamera() {
    const hidden = this._offscreen || this._autoHidden || (typeof document !== "undefined" && document.hidden);
    // The live stream stops while the card is out of sight (another tab, scrolled away) and starts again after.
    const slot = this.shadowRoot.querySelector?.("[data-stream]");
    if (hidden || !slot || !this.isConnected) this._dropStream();
    else this._syncStream(slot);
    if (hidden) return;
    for (const [key, img] of this._camNodes || []) {
      const id = key.split("|")[0];
      const base = this._s(id)?.attributes?.entity_picture;
      if (!base) continue;
      const url = freshUrl(base, this._stamp);
      if (img.getAttribute("src") === url) continue;
      if (!img.hasAttribute("src") || typeof Image !== "function") {
        img.setAttribute("src", url);
        continue;
      }
      // One picture at a time: a camera slower than refresh_interval would pile up requests, each one dropped by the next.
      if (this._camNext?.for === id && Date.now() - this._camNext.at < PICTURE_MAX_MS) continue;
      const next = new Image();
      next.src = url;
      const asked = { for: id, at: Date.now() };
      this._camNext = asked;
      const done = (ok) => {
        if (this._camNext !== asked) return;
        this._camNext = null;
        if (ok) img.setAttribute("src", url);
      };
      next.decode().then(
        () => done(true),
        () => done(false),
      );
    }
  }

  _startRefresh() {
    clearInterval(this._refresh);
    this._refresh = null;
    if (!this.isConnected || !this._config) return;
    const sec = clampInt(this._config.refresh_interval, DEFAULT_REFRESH, 0, 3600);
    if (!sec) return;
    this._refresh = setInterval(() => {
      this._stamp = Date.now();
      this._syncCamera();
    }, sec * 1000);
  }

  // Thumbnail of a visit: the snapshot the card took, else the snapshot image entity, else the camera.
  _snapSrc(dev, ms) {
    const cap = this._captures.find((c) => c.ms === ms && c.url);
    if (cap) return cap.url;
    return ms === this._lastVisit(dev)?.ms ? this._s(dev.roles.snapshot)?.attributes?.entity_picture || null : null;
  }

  _thumb(dev, ms, cls = "") {
    const cap = this._captures.find((c) => c.ms === ms && c.url);
    const src = this._snapSrc(dev, ms);
    const target = cap ? dev.roles.camera : dev.roles.snapshot || dev.roles.camera;
    return `<div class="thumb ${cls}" ${target ? `role="button" tabindex="0" data-entity="${esc(target)}"` : ""}>${src ? `<img src="${esc(src)}" alt="">` : svgIcon(ICONS.bell_ring)}</div>`;
  }

  // ---- Actions -----------------------------------------------------------

  _opener(dev) {
    const id = dev.roles.opener;
    return id && OPENER_DOMAINS.includes(domainOf(id)) ? id : null;
  }

  _muteState(dev) {
    const id = dev.roles.mute;
    const s = this._s(id);
    if (!s) return null;
    const p = this._pending?.[id];
    let on = s.state === "on";
    if (p && Date.now() < p.until && s.state !== p.state) on = p.state === "on";
    else if (p) delete this._pending[id];
    const inverted = this._config.mute_inverted ?? roleKey(this._hass.entities?.[id] || { entity_id: id }, dev.slugs).split(" ").some((k) => SOUND_RE.test(k));
    return { id, on, muted: inverted ? !on : on, available: s.state !== "unavailable" };
  }

  // Options of the doorbell's message select (UniFi Protect "Doorbell text"), [] without one.
  _selectOptions(dev) {
    return (this._s(dev.roles.message_select)?.attributes?.options || []).map(String);
  }

  // The quick messages: the `messages` option (those that can go somewhere), else the options of the doorbell's
  // message select.
  _messages(dev) {
    const own = (this._config.messages || []).map((m) => String(m)).filter(Boolean);
    return own.length ? own.filter((m) => this._messageTarget(dev, m)) : this._selectOptions(dev);
  }

  // The speaker and engine of text-to-speech, or null.
  _tts() {
    const player = this._config.tts_entity;
    if (!player) return null;
    const engine = this._config.tts_engine || defaultTtsEngine(this._hass);
    return engine ? { kind: "tts", entity: player, engine } : null;
  }

  // Where a quick message goes: one of the select's options is selected; any other text goes to the doorbell's text
  // entity (UniFi Protect LCD), else to the speaker (text-to-speech). Without `text`: whether a message can go anywhere.
  _messageTarget(dev, text) {
    const sel = dev.roles.message_select;
    if (sel && this._s(sel) && (text === undefined || this._selectOptions(dev).includes(text))) return { kind: "select", entity: sel };
    const msg = dev.roles.message;
    if (msg && domainOf(msg) === "text" && this._s(msg)) return { kind: "text", entity: msg };
    return this._tts();
  }

  _sendMessage(dev, text) {
    const target = text ? this._messageTarget(dev, text) : null;
    if (!target) return;
    if (target.kind === "select") return this._call("select", "select_option", { entity_id: target.entity, option: text });
    if (target.kind === "text") return this._call("text", "set_value", { entity_id: target.entity, value: text });
    return this._call("tts", "speak", { entity_id: target.engine, media_player_entity_id: target.entity, message: text, cache: true });
  }

  // A lock that asks for a code (code_format) is opened from its own dialog, where the code is typed.
  _needsCode(dev) {
    const id = this._opener(dev);
    return domainOf(id) === "lock" && !!this._s(id)?.attributes?.code_format;
  }

  _open(dev) {
    const id = this._opener(dev);
    if (!id) return;
    const d = domainOf(id);
    // The Open button shows that the request left until the device answers (a few seconds at most).
    this._opening = Date.now();
    clearTimeout(this._openingTimer);
    this._openingTimer = setTimeout(() => {
      this._opening = 0;
      this._lastDeps = null;
      this._update();
    }, OPENING_MS);
    this._lastDeps = null;
    this._update();
    const done = () => {
      this._opening = 0;
      this._lastDeps = null;
      this._update();
    };
    if (d === "lock") {
      // A lock that can open (latch / door strike, LockEntityFeature.OPEN) is opened; otherwise unlocked.
      const open = (Number(this._s(id)?.attributes?.supported_features) & 1) === 1;
      return this._call("lock", open ? "open" : "unlock", { entity_id: id }, done);
    }
    if (d === "button" || d === "input_button") return this._call(d, "press", { entity_id: id }, done);
    if (d === "script") return this._call("script", "turn_on", { entity_id: id }, done);
    return this._call("switch", "turn_on", { entity_id: id }, done);
  }

  _toggleMute(dev) {
    const m = this._muteState(dev);
    if (!m) return;
    const domain = domainOf(m.id);
    const next = m.on ? "off" : "on";
    this._pending = { ...this._pending, [m.id]: { state: next, until: Date.now() + PENDING_MS } };
    clearTimeout(this._pendingTimer);
    this._pendingTimer = setTimeout(() => this._update(), PENDING_MS + 100);
    this._lastDeps = null;
    this._update();
    return this._call(domain, m.on ? "turn_off" : "turn_on", { entity_id: m.id }, () => {
      if (this._pending) delete this._pending[m.id];
      this._update();
    });
  }

  _actionButtons(dev, round = false) {
    if (this._config.show_actions === false) return "";
    const off = this._offline(dev);
    const out = [];
    const btn = (action, icon, label, cls = "", disabled = false) =>
      `<button class="btn${round ? " round" : ""} ${cls}${disabled ? " disabled" : ""}" data-action="${action}" title="${esc(label)}" aria-label="${esc(label)}"${disabled ? ' aria-disabled="true"' : ""}${cls.includes("busy") ? ' aria-busy="true"' : ""}>${svgIcon(icon)}${round ? "" : `<span>${esc(label)}</span>`}</button>`;
    const opener = this._opener(dev);
    if (opener) {
      const s = this._s(opener);
      // A button entity's state is the time it was last pressed, "unknown" until then: only "unavailable" disables it.
      const busy = Date.now() - (this._opening || 0) < OPENING_MS;
      out.push(btn("open", domainOf(opener) === "lock" ? ICONS.lock_open : ICONS.door_open, this._t("open"), `accent${busy ? " busy" : ""}`, !s || s.state === "unavailable"));
    }
    if (!round && this._messageTarget(dev)) out.push(btn("messages", ICONS.message, this._t("message"), "", off));
    const m = this._muteState(dev);
    if (m) out.push(btn("mute", m.muted ? ICONS.volume_off : ICONS.volume_high, this._t(m.muted ? "unmute" : "mute"), m.muted ? "on" : "", !m.available));
    return out.join("");
  }

  // ---- Clicks and popups -------------------------------------------------

  _onClick(ev) {
    const path = ev.composedPath();
    const el = path.find((n) => n.dataset && (n.dataset.entity !== undefined || n.dataset.action));
    if (!this._popup && Date.now() - (this._popupClosedAt ?? 0) < CONFIRM_GUARD_MS) {
      ev.stopPropagation();
      return;
    }
    const { dev } = findDevice(this._hass, this._config);
    if (this._popup) {
      ev.stopPropagation();
      const action = el?.dataset.action;
      if (action === "confirm_ok") {
        this._closePopup();
        if (dev) this._open(dev);
      } else if (action === "send" && dev) {
        const text = this._messages(dev)[Number(el.dataset.index)];
        this._closePopup();
        this._sendMessage(dev, text);
      } else if (action === "popup_cancel" || (action === "popup_backdrop" && path[0] === el)) {
        this._closePopup();
      }
      return;
    }
    if (!el || !dev) return;
    ev.stopPropagation();
    const { action, entity } = el.dataset;
    if (el.classList?.contains("disabled")) return;
    if (action === "zoom") return this._toggleZoom(ev);
    if (action === "toggle_section") {
      const key = el.dataset.section;
      this._toggled = new Map(this._toggled).set(key, !this._isCollapsed(key));
      return this._update();
    }
    if (action === "open") {
      if (el.classList?.contains("busy")) return;
      // The code is typed in the lock's own dialog, which asks before opening as well.
      if (this._needsCode(dev)) return this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: this._opener(dev) }, bubbles: true, composed: true }));
      if (this._config.confirm_open === false) return this._open(dev);
      const s = this._s(this._opener(dev));
      return this._openPopup({ kind: "confirm", text: this._t("confirm_open", { name: s?.attributes?.friendly_name || this._opener(dev) }) });
    }
    if (action === "live") return this._setLive(dev, !this._liveFor);
    if (action === "talk" || action === "hold_open") return;
    if (action === "messages") return this._openPopup({ kind: "messages" });
    if (action === "mute") return this._toggleMute(dev);
    if (entity) this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: entity }, bubbles: true, composed: true }));
  }

  _toggleZoom() {}

  _isCollapsed(key) {
    if (this._toggled?.has(key)) return this._toggled.get(key);
    const c = this._config.collapsed ?? DEFAULT_COLLAPSED;
    return (Array.isArray(c) ? c : [c]).includes(key);
  }

  _openPopup(popup) {
    this._popup = popup;
    window.addEventListener("keydown", this._onKey);
    this._update();
  }

  _closePopup() {
    this._popup = null;
    this._popupClosedAt = Date.now();
    window.removeEventListener("keydown", this._onKey);
    this._update();
  }

  _popupHtml() {
    const p = this._popup;
    let body;
    if (p.kind === "confirm") {
      body = `<div class="msg">${esc(p.text)}</div>
        <div class="modal-actions">
          <button class="btn" data-action="popup_cancel"><span>${esc(this._t("cancel"))}</span></button>
          <button class="btn accent" data-action="confirm_ok">${svgIcon(ICONS.lock_open)}<span>${esc(this._t("open"))}</span></button>
        </div>`;
    } else {
      const { dev } = findDevice(this._hass, this._config);
      const list = dev ? this._messages(dev) : [];
      body = `<div class="modal-title">${svgIcon(ICONS.message)}<span>${esc(this._t("quick_message"))}</span></div>
        ${
          list.length
            ? `<div class="msg-list">${list.map((m, i) => `<button class="btn" data-action="send" data-index="${i}">${svgIcon(ICONS.send)}<span>${esc(m)}</span></button>`).join("")}</div>`
            : `<div class="msg muted">${esc(this._t("no_messages"))}</div>`
        }
        <div class="modal-actions"><button class="btn" data-action="popup_cancel"><span>${esc(this._t("cancel"))}</span></button></div>`;
    }
    return `<style>${DIALOG_STYLE}</style><div class="backdrop" data-action="popup_backdrop"><div class="modal" role="dialog" aria-modal="true" tabindex="-1">${body}</div></div>`;
  }
}

export class DoorbellCard extends DoorbellBase {
  static getConfigElement() {
    return document.createElement("doorbell-card-editor");
  }

  static getStubConfig(hass) {
    const m = resolve(hass);
    const dev = m?.devices[0];
    return dev ? { device: dev.id } : {};
  }

  getCardSize() {
    return this._autoHidden ? 0 : 9;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6 };
  }

  _render() {
    const { dev, error } = findDevice(this._hass, this._config);
    if (error) return this._errorCard(error);
    const c = this._config;
    const status = this._status(dev);
    const parts = [this._hero(dev, status)];
    if (c.show_camera !== false && dev.roles.camera) parts.push(this._camera(dev, status));
    const actions = this._actionButtons(dev);
    if (actions) parts.push(`<div class="actions">${actions}</div>`);
    if (c.show_details !== false) parts.push(this._details(dev));
    if (c.show_history !== false && dev.roles.doorbell) parts.push(this._historySection(dev));
    return `<style>${BASE_STYLE}${FULL_STYLE}${this._styles()}</style>
      <ha-card>
        ${this._header(dev, status, this._subtitle(dev))}
        <div class="content">${parts.filter(Boolean).join("")}</div>
      </ha-card>`;
  }

  _camera(dev, status) {
    const live = this._liveView(dev);
    const det = status.key === "person" || status.key === "motion";
    const tap = this._tapLive(dev);
    const controls = live ? this._liveControls(dev) : "";
    const name = this._s(dev.roles.camera)?.attributes?.friendly_name || this._t("opt_camera");
    // A tap opens the live view (or closes it); always live or `live_on_tap: false`, the camera's dialog as before.
    const target = tap ? `data-action="live" aria-pressed="${live}"` : `data-entity="${esc(dev.roles.camera)}"`;
    return `<div class="cam${status.key === "ringing" ? " ringing" : ""}${controls ? " with-controls" : ""}" role="button" tabindex="0" ${target} aria-label="${esc(tap ? this._t(live ? "back_snapshot" : "view_live") : name)}">
      ${this._cameraSlot(dev)}
      ${tap && !live ? `<span class="glass play">${svgIcon(ICONS.play)}</span>` : ""}
      ${controls}
      ${live ? `<span class="glass badge live"><span class="dot"></span>${esc(this._t("live"))}</span>` : ""}
      ${det ? `<span class="glass det ${status.cls}">${svgIcon(status.key === "person" ? ICONS.person : ICONS.motion)}${esc(status.text)}</span>` : ""}
      ${status.key === "ringing" ? `<span class="glass banner">${svgIcon(ICONS.bell_ring)}<span>${esc(this._t("someone_at_door"))}</span></span>` : ""}
    </div>`;
  }

  // Picture, then the big line and the last visitor (time, day, how long ago) with its snapshot when there is one.
  // The status is already in the header pill: while idle the big line is the last visitor's time (under a small
  // "Last visitor" caption) instead of repeating "Idle"; any other state (ringing, person, motion, unlocked,
  // offline) stays big, above the last visitor.
  _hero(dev, status) {
    const c = this._config;
    const idle = status.key === "idle";
    const lines = idle ? [] : [`<div class="state ${status.cls}">${esc(status.text)}</div>`];
    let snap = "";
    if (c.show_last !== false) {
      const last = this._lastVisit(dev);
      const l = this._locale();
      if (last) {
        const kinds = { ring: ICONS.bell_ring, person: ICONS.person, motion: ICONS.motion };
        const cls = last.kind === "ring" ? "ringing" : "active";
        const attrs = `role="button" tabindex="0" data-entity="${esc(last.entity)}"`;
        const when = `<div class="line">${svgIcon(ICONS.clock)}<span>${esc(`${dayLabel(this._hass, this._config, last.ms)} · ${ago(l, last.ms)}`)}</span></div>`;
        if (idle) {
          lines.push(
            `<div class="line visit clickable ${cls}" ${attrs}>${svgIcon(kinds[last.kind])}<span>${esc(this._t("last_visitor"))}</span></div>`,
            `<div class="state visit-time clickable" ${attrs}>${esc(clock(l, last.ms))}</div>`,
            when,
          );
        } else {
          lines.push(`<div class="line visit clickable ${cls}" ${attrs}>${svgIcon(kinds[last.kind])}<span>${esc(this._t("last_visitor"))} · <b>${esc(clock(l, last.ms))}</b></span></div>`, when);
        }
        if (this._snapSrc(dev, last.ms)) snap = this._thumb(dev, last.ms, "snap");
      } else if (idle) {
        lines.push(`<div class="state visit-time">${esc(this._t("no_visitor"))}</div>`);
      } else {
        lines.push(`<div class="line">${svgIcon(ICONS.bell_ring)}<span>${esc(this._t("no_visitor"))}</span></div>`);
      }
    }
    const picture = this._picture(dev, status);
    if (!picture && !lines.length && !snap) return "";
    return `<div class="hero">
      ${picture}
      <div class="info">
        ${lines.join("")}
      </div>
      ${snap}
    </div>`;
  }

  _sectionTitle(key, icon, label, extra = "") {
    const closed = this._isCollapsed(key);
    return `<div class="section-title" role="button" tabindex="0" data-action="toggle_section" data-section="${key}" aria-expanded="${!closed}">${svgIcon(icon)}<span>${esc(label)}</span>${extra}${svgIcon(ICONS.chevron_down, "chevron")}</div>`;
  }

  _tile(id, icon, label, value, cls = "") {
    return `<div class="tile clickable ${cls}" role="button" tabindex="0" data-entity="${esc(id || "")}"><div class="k">${svgIcon(icon)}<span>${esc(label)}</span></div><div class="v">${esc(value)}</div></div>`;
  }

  _fmtState(id) {
    const s = this._s(id);
    if (!s) return "—";
    try {
      if (this._hass.formatEntityState) return this._hass.formatEntityState(s);
    } catch (_e) {
      /* older Home Assistant */
    }
    const v = String(s.state).replace(/_/g, " ");
    return v.charAt(0).toUpperCase() + v.slice(1);
  }

  _details(dev) {
    const r = dev.roles;
    const l = this._locale();
    const tiles = [];
    const today = this._rings(dev).filter((ms) => ms >= startOfDay(Date.now())).length;
    if (r.doorbell) tiles.push(this._tile(r.doorbell, ICONS.bell_ring, this._t("rings_today"), String(today)));
    const motionAt = lastOn(this._s(r.motion)) ?? (valid(this._s(r.motion)) ? Date.parse(this._s(r.motion).last_changed) : null);
    if (r.motion) tiles.push(this._tile(r.motion, ICONS.motion, this._t("last_motion"), Number.isFinite(motionAt) ? ago(l, motionAt) : "—"));
    if (domainOf(r.opener) === "lock") {
      const st = this._s(r.opener)?.state;
      const cls = st === "jammed" ? "crit" : ["unlocked", "open", "opening", "unlocking"].includes(st) ? "warn" : "";
      tiles.push(this._tile(r.opener, st === "locked" ? ICONS.lock : ICONS.lock_open, this._t("lock"), this._fmtState(r.opener), cls));
    }
    const b = this._s(r.battery);
    if (b) {
      const v = Number.parseFloat(b.state);
      const cls = Number.isFinite(v) ? (v <= 10 ? "crit" : v <= 25 ? "warn" : "ok") : "";
      tiles.push(this._tile(r.battery, ICONS.battery, this._t("battery"), Number.isFinite(v) ? pct(v) : "—", cls));
    }
    if (!tiles.length) return "";
    const closed = this._isCollapsed("details");
    return `<div>${this._sectionTitle("details", ICONS.info, this._t("details"))}${closed ? "" : `<div class="tiles">${tiles.join("")}</div>`}</div>`;
  }

  _historySection(dev) {
    const closed = this._isCollapsed("history");
    const count = clampInt(this._config.history_count, DEFAULT_HISTORY_COUNT, 1, 50);
    const hours = clampInt(this._config.history_hours, DEFAULT_HISTORY_HOURS, 1, 24 * 30);
    const rings = this._rings(dev).filter((ms) => ms >= Date.now() - hours * 3600000);
    const l = this._locale();
    const extra = rings.length ? `<span class="count muted">· ${rings.length}</span>` : "";
    let body = "";
    if (!closed) {
      body = rings.length
        ? `<div class="hist">${rings
            .slice(0, count)
            .map(
              (ms) =>
                `<div class="hist-row">${this._thumb(dev, ms)}<span class="day">${esc(dayLabel(this._hass, this._config, ms))}</span><span class="time">${esc(clock(l, ms))}</span><span class="rel">${esc(ago(l, ms))}</span></div>`,
            )
            .join("")}</div>`
        : `<div class="empty">${esc(this._history === undefined ? "…" : this._t("no_history", { hours }))}</div>`;
    }
    return `<div>${this._sectionTitle("history", ICONS.history, this._t("history"), extra)}${body}</div>`;
  }
}

// The mini card is a full card drawn compact: its detail button (top right, `zoom: false` removes it) switches it to
// the full card's content and back, and a click anywhere else on the page brings the compact view back.
export class DoorbellMiniCard extends DoorbellCard {
  constructor() {
    super();
    this._unzoom = watchOutside(
      (ev) => isOutside(this, ev),
      () => {
        if (this._zoomed) this._setZoom(false);
      },
    );
  }

  static getConfigElement() {
    return document.createElement("doorbell-mini-card-editor");
  }

  connectedCallback() {
    super.connectedCallback();
    this._unzoom.on();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._unzoom.off();
    // Back to the compact view once off the screen (see the full card).
    this._zoomed = false;
  }

  _onAutoHidden() {
    super._onAutoHidden();
    this._zoomed = false;
  }

  getCardSize() {
    if (this._autoHidden) return 0;
    return this._zoomed ? super.getCardSize() : 2;
  }

  getGridOptions() {
    return { ...(this._zoomed ? super.getGridOptions() : { columns: 6, min_columns: 6 }), rows: "auto" };
  }

  _zoomButton() {
    if (this._config.zoom === false) return "";
    const z = this._zoomed;
    const label = esc(this._t(z ? "zoom_out" : "zoom_in"));
    return `<button class="zoom" data-action="zoom" title="${label}" aria-label="${label}">${svgIcon(z ? ICONS.collapse : ICONS.expand)}</button>`;
  }

  _setZoom(on) {
    this._zoomed = on;
    this._update();
    this.dispatchEvent(new CustomEvent("iron-resize", { bubbles: true, composed: true }));
  }

  _toggleZoom(ev) {
    this._setZoom(!this._zoomed);
    if (ev?.detail === 0) this.shadowRoot.querySelector(".zoom")?.focus({ preventScroll: true });
  }

  _render() {
    if (this._zoomed) return super._render();
    const { dev, error } = findDevice(this._hass, this._config);
    if (error) return this._errorCard(error);
    const status = this._status(dev);
    const last = this._lastVisit(dev);
    const l = this._locale();
    const main = last ? `${this._t("last_visitor")} ${clock(l, last.ms)}` : this._t("no_visitor");
    const sub = last ? `${dayLabel(this._hass, this._config, last.ms)} · ${ago(l, last.ms)}` : this._subtitle(dev);
    const controls = this._actionButtons(dev, true);
    return `<style>${BASE_STYLE}${MINI_STYLE}${this._styles()}</style>
      <ha-card>
        ${this._header(dev, status, "")}
        <div class="content">
          ${this._picture(dev, status)}
          <div class="info clickable" role="button" tabindex="0" data-entity="${esc(last?.entity || dev.roles.doorbell || "")}">
            <div class="main">${esc(main)}</div>
            ${sub ? `<div class="line">${svgIcon(ICONS.clock)}<span>${esc(sub)}</span></div>` : ""}
          </div>
          ${controls ? `<div class="controls">${controls}</div>` : ""}
        </div>
      </ha-card>`;
  }
}
