// ---------------------------------------------------------------------------
// Live player
// ---------------------------------------------------------------------------
import { dbFrigateFailed, dbFrigateForget } from "./frigate.js";

// The <video> (or <img>) of Home Assistant's player, through its shadow roots (picture in picture).
export const dbFindMedia = (root, selector) => {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!node) continue;
    const found = node.querySelector?.(selector);
    if (found) return found;
    if (node.shadowRoot) stack.push(node.shadowRoot);
    for (const el of node.querySelectorAll?.("*") ?? []) if (el.shadowRoot) stack.push(el.shadowRoot);
  }
  return null;
};

// The card's player. Home Assistant's own (ha-camera-stream) starts HLS and WebRTC side by side and keeps the one that
// loads: two sessions per camera (a Tapo camera allows very few), and the picture changes size as each player takes
// over. A camera that offers WebRTC plays it alone here (ha-web-rtc-player, one session in go2rtc), its last still as
// the poster while the session starts; Home Assistant's player is the fallback, for the other cameras and a WebRTC
// session that brings no video. As in ha-camera-card.
export const DB_STREAM_FEATURE = 2;
// A WebRTC session that brings no video gives way to HLS alone (ha-hls-player): Home Assistant's player would start
// WebRTC again beside it, two sessions once more. WebRTC is then tried behind the HLS, later and later, and takes its
// place with its first frame. A camera back on screen starts with HLS until then.
export const DB_RTC_RETRY_MS = [60000, 300000, 900000];
export const DB_RTC_TRIAL_MS = 60000;
export class DbCameraStream extends HTMLElement {
  // The card gives hass only to a player that declares it; passed on to the inner one.
  static elementProperties = new Map([["hass", {}]]);

  constructor() {
    super();
    this._muted = true;
    this._controls = false;
    this._caps = new Map(); // entity → true (WebRTC), false, or the pending request
    this._hls = new Set(); // entities that offer HLS too
    this._failed = new Set(); // entities whose WebRTC session brought no video
    this._hlsFailed = new Set(); // entities whose HLS brought none either: Home Assistant's player
    this._alone = new Set(); // entities whose HLS stopped during a trial: one session at a time
    this._tries = 0;
    this._player = null;
    this._frigate = null;
    dbFrigateForget();
    this.addEventListener("db-frigate-failed", (ev) => {
      ev.stopPropagation();
      if (ev.target !== this._player || !this._frigate) return;
      dbFrigateFailed.set(this._frigate.key, Date.now());
      this._sync();
    });
    this.addEventListener("streams", (ev) => {
      const none = ev.detail?.hasVideo === false;
      if (this._trial && ev.target === this._trial) {
        ev.stopPropagation();
        if (none) this._retryLater();
        else this._takeTrial();
        return;
      }
      if (ev.target !== this._player || !none) return;
      const id = this._player.entityid;
      if (this._player.localName === "ha-web-rtc-player") this._failed.add(id);
      else if (this.hls && this._trial) {
        // The camera does not stand a second session: HLS again, alone, and no more trial behind it
        this._alone.add(id);
        this._use(null);
      } else if (this.hls) this._hlsFailed.add(id);
      else return;
      this._sync();
    });
  }

  connectedCallback() {
    if (this.hls) this._retryLater();
  }

  disconnectedCallback() {
    this._stopTrial();
  }

  get stateObj() {
    return this._obj;
  }
  set stateObj(v) {
    if (v === this._obj) return;
    if (!v && this._obj) this._forget(this._obj.entity_id);
    this._obj = v;
    this._sync();
  }
  // A Frigate source (dbFrigateSource), or null: Home Assistant's player.
  get frigate() {
    return this._frigate;
  }
  set frigate(v) {
    if ((v?.key ?? null) === (this._frigate?.key ?? null)) return;
    this._frigate = v ?? null;
    this._sync();
  }
  get hass() {
    return this._hass;
  }
  set hass(v) {
    this._hass = v;
    this._pass("hass", v);
  }
  get muted() {
    return this._muted;
  }
  set muted(v) {
    this._muted = !!v;
    this._pass("muted", this._muted);
  }
  get controls() {
    return this._controls;
  }
  set controls(v) {
    this._controls = !!v;
    this._pass("controls", this._controls);
  }
  get fitMode() {
    return this._fit;
  }
  set fitMode(v) {
    this._fit = v;
    this._pass("fitMode", v);
  }
  get aspectRatio() {
    return this._ratio;
  }
  set aspectRatio(v) {
    this._ratio = v;
    this._pass("aspectRatio", v);
  }
  get updateComplete() {
    return this._player?.updateComplete ?? Promise.resolve(true);
  }

  // Two-way audio: the microphone belongs to Home Assistant's WebRTC player (its ha-camera-stream hands over to it).
  get canTalk() {
    return typeof this._player?.toggleMicrophone === "function" && !this.hls;
  }

  toggleMicrophone() {
    return this.canTalk ? Promise.resolve(this._player.toggleMicrophone()) : Promise.reject(new Error("no microphone"));
  }

  _pass(key, v) {
    if (this._player) this._player[key] = v;
  }

  // Emptied (off screen, a camera going away). A failed WebRTC is not waited for again where HLS plays: the camera comes
  // back with HLS, and WebRTC is tried behind it. Without HLS, or without
  // trials (_alone), it gets another chance.
  _forget(id) {
    if (!this._hls.has(id) || this._hlsFailed.has(id) || this._alone.has(id)) this._failed.delete(id);
    this._hlsFailed.delete(id);
    this._tries = 0;
    dbFrigateForget();
  }

  // Whether HLS plays alone, in place of a WebRTC that failed
  get hls() {
    return this._player?.localName === "ha-hls-player";
  }

  // One of Home Assistant's players (ha-web-rtc-player, ha-hls-player) for a camera.
  _single(tag, obj) {
    const player = document.createElement(tag);
    player.entityid = obj.entity_id;
    // The camera's last still while the session starts (connection, then the first keyframe): a picture at once
    // instead of a black frame.
    const still = obj.attributes?.entity_picture;
    if (still) player.posterUrl = this._hass?.hassUrl ? this._hass.hassUrl(still) : still;
    player.setAttribute("autoplay", "");
    player.setAttribute("playsinline", "");
    player.autoplay = true;
    player.playsinline = true;
    return player;
  }

  // ── WebRTC tried again behind the HLS ──
  _stopTrial() {
    clearTimeout(this._retry);
    this._trial?.remove();
    this._trial = null;
  }

  _retryLater() {
    this._stopTrial();
    if (this._alone.has(this._obj?.entity_id)) return;
    this._retry = setTimeout(() => this._tryRtc(), DB_RTC_RETRY_MS[Math.min(this._tries, DB_RTC_RETRY_MS.length - 1)]);
  }

  // Heard, or in picture in picture: the player is not changed under the user
  _busy() {
    if (!this._muted || document.pictureInPictureElement) return true;
    return dbFindMedia(this._player, "video")?.webkitPresentationMode === "picture-in-picture";
  }

  _tryRtc() {
    if (!this.hls || !this._obj || !this.isConnected) return;
    if (this._busy()) {
      this._retryLater();
      return;
    }
    this._tries++;
    const trial = this._single("ha-web-rtc-player", this._obj);
    this._dress(trial);
    trial.style.cssText = "position: absolute; inset: 0; opacity: 0; pointer-events: none;";
    this._trial = trial;
    this.append(trial);
    this._retry = setTimeout(() => this._retryLater(), DB_RTC_TRIAL_MS);
  }

  _takeTrial() {
    if (this._busy()) {
      this._retryLater();
      return;
    }
    const trial = this._trial;
    this._trial = null;
    clearTimeout(this._retry);
    this._failed.delete(trial.entityid);
    this._player.remove();
    this._player = trial;
    this._dress(trial);
    trial.style.cssText = "";
    this.dispatchEvent(new Event("load", { bubbles: true, composed: true }));
    this.dispatchEvent(new Event("db-player"));
  }

  // WebRTC alone when the camera offers it; asked once per camera.
  _webRtc(id) {
    const known = this._caps.get(id);
    if (typeof known === "boolean") return known;
    if (known) return undefined; // asking
    if (!this._hass?.callWS || !customElements.get("ha-web-rtc-player")) return false;
    const ask = this._hass
      .callWS({ type: "camera/capabilities", entity_id: id })
      .then(
        (caps) => {
          this._caps.set(id, !!caps?.frontend_stream_types?.includes("web_rtc"));
          if (caps?.frontend_stream_types?.includes("hls")) this._hls.add(id);
        },
        () => this._caps.set(id, false),
      )
      .then(() => {
        if (this._obj?.entity_id === id) this._sync();
      });
    this._caps.set(id, ask);
    return undefined;
  }

  _sync() {
    const obj = this._obj;
    const id = obj?.entity_id;
    const live = !!id && (obj.attributes?.supported_features & DB_STREAM_FEATURE) !== 0;
    const f = this._frigate;
    if (live && f && !dbFrigateFailed.has(f.key)) {
      const p = this._player;
      if (p?.localName !== "db-frigate-player" || p.source.key !== f.key) {
        const player = document.createElement("db-frigate-player");
        player.source = f;
        const still = obj.attributes?.entity_picture;
        if (still) player.posterUrl = this._hass?.hassUrl ? this._hass.hassUrl(still) : still;
        this._use(player);
      }
      return;
    }
    const rtc = live && !this._failed.has(id) ? this._webRtc(id) : false;
    if (rtc === undefined) {
      this._use(null); // nothing until the camera says what it offers: no HLS session for nothing
      return;
    }
    if (rtc) {
      const p = this._player;
      if (p?.localName !== "ha-web-rtc-player" || p.entityid !== id) this._use(this._single("ha-web-rtc-player", obj));
      return;
    }
    if (live && this._failed.has(id) && this._hls.has(id) && !this._hlsFailed.has(id) && customElements.get("ha-hls-player")) {
      if (!this.hls || this._player.entityid !== id) {
        this._use(this._single("ha-hls-player", obj));
        this._tries = 0;
        this._retryLater();
      }
      return;
    }
    if (!id) {
      this._use(null);
      return;
    }
    if (this._player?.localName !== "ha-camera-stream") this._use(document.createElement("ha-camera-stream"));
    this._player.stateObj = obj;
  }

  _use(player) {
    this._stopTrial();
    this._player?.remove();
    this._player = player;
    if (player) {
      this._dress(player);
      this.append(player);
      this.dispatchEvent(new Event("player-changed"));
    }
    this.dispatchEvent(new Event("db-player"));
  }

  _dress(player) {
    player.hass = this._hass;
    player.muted = this._muted;
    player.controls = this._controls;
    player.fitMode = this._fit;
    player.aspectRatio = this._ratio;
  }
}
if (!customElements.get("db-camera-stream")) customElements.define("db-camera-stream", DbCameraStream);

// The card is drawn again around what plays (`data-keep`: the live stream, the recordings): taken out of the page, even
// for an instant, a player closes its session and starts another. These elements and those around them stay, with
// their new attributes; all the others are the new ones. False when the new page has none of them, or has them in
// another shape: nothing is touched.
export const DB_KEPT_ATTRIBUTES = ["popover", "idle", "locked", "zoomed", "zoom-ease", "style"];
export const dbFillAround = (root, html) => {
  const next = document.createElement("template");
  next.innerHTML = html;
  const names = (el) => [...(el.dataset?.keep ? [el] : []), ...(el.querySelectorAll?.("[data-keep]") ?? [])].map((n) => n.dataset.keep);
  const now = new Set(names(next.content));
  const both = new Set(names(root).filter((k) => now.has(k)));
  if (!both.size) return false;
  const kept = (el) => names(el).filter((k) => both.has(k)).join("|");
  const plan = [];
  const match = (old, fresh) => {
    const [olds, news] = [[...old.children].filter(kept), [...fresh.children].filter(kept)];
    plan.push([old, fresh, olds, news]);
    return olds.length === news.length && olds.every((o, i) => o.localName === news[i].localName && kept(o) === kept(news[i]) && (o.dataset.keep || match(o, news[i])));
  };
  if (!match(root, next.content)) return false;
  for (const [old, fresh, olds, news] of plan) {
    for (const c of [...old.childNodes]) if (!olds.includes(c)) c.remove();
    let i = 0;
    for (const c of [...fresh.childNodes]) {
      if (c !== news[i]) {
        old.insertBefore(c, olds[i] ?? null);
        continue;
      }
      const o = olds[i++];
      for (const { name } of [...o.attributes]) if (!c.hasAttribute(name) && !DB_KEPT_ATTRIBUTES.includes(name)) o.removeAttribute(name);
      for (const { name, value } of c.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
    }
  }
  return true;
};
