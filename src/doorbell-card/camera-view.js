// ---------------------------------------------------------------------------
// The camera on the card: live view, fullscreen, zoom, HD / SD, recordings
// ---------------------------------------------------------------------------
import { cameraStreams } from "./camera-streams.js";
import { DEFAULT_COLLAPSED, DEFAULT_OVERLAY_SECONDS, HOLD_OPEN_MS, ICONS, LIVE_LEAVE_MS, LIVE_MAX_MS, OPENING_MS, SECOND_LENS_MS } from "./constants.js";
import { DbLensInset, dbLensName, dbLensView } from "./dual-lens.js";
import { dbFrigate, dbFrigateSource, dbGone, dbIsFrigate } from "./frigate.js";
import { domainOf, esc, freshUrl, svgIcon, valid } from "./helpers.js";
import { dbFindMedia } from "./live-player.js";
import { dbWatchPlay } from "./play-watch.js";
import { dbRecAuto, dbRecConf, dbRecSources, dbRecStorage } from "./recordings-source.js";
import { findDevice } from "./registry-based-resolution.js";
import { DB_CLIPS_REFETCH_MS, dbRingClip, dbRingDays } from "./ring-clips.js";
import { DbVideoIdle } from "./video-idle.js";
import { DB_DOUBLE_TAP_MS, DbVideoZoom, dbKeepScroll } from "./video-zoom.js";
import { rcOn } from "./in-place-redraw.js";

// The HD / SD choice of this browser, for the cameras that give both streams (a camera's own select keeps its own).
export const DB_QUALITY_KEY = "doorbell-card-quality";
// What `hide_overlay` may leave out of the live view.
export const DB_OVERLAY = ["live", "quality", "sound", "pip", "details", "full", "talk", "open"];

// The camera the card was asked for: a Frigate one stays it while its native camera stands for it, and a dual lens one
// whichever lens is large.
export const cameraKey = (dev) => dev.roles.frigate || dev.roles.first_lens || dev.roles.camera;

export const CameraView = (Base) =>
  class extends Base {
    // ---- What plays ------------------------------------------------------

    // `live_permission` (juju35/ha-camera#200): whether Home Assistant allows the live view now. Only `on` does: an entity
    // that is off, missing, unknown or unavailable does not. Without the option, always.
    _allowed() {
      const id = this._config.live_permission;
      return !id || this._s(id)?.state === "on";
    }

    // Always live (`camera_view: live`); with a permission, a tap is needed every time, and with `live_ask_again` once the
    // page was hidden.
    _alwaysLive() {
      return this._config.camera_view === "live" && !this._config.live_permission && !this._again;
    }

    // `live_ask_again` (juju35/ha-camera#203): the page hidden (phone locked, another app or tab) closes the live view,
    // picture in picture included, and it waits for a tap; a player that comes meanwhile starts nothing.
    _askAgain() {
      if (this._config.live_ask_again !== true) return;
      if (this._pipOn()) this._pip();
      this._again = true;
      this._setLive(null, false);
    }

    // The live view is there: always or opened by a tap.
    _liveView(dev) {
      const id = dev.roles.camera;
      if (!id || !this._camShown(id) || !this._allowed()) return false;
      const on = this._alwaysLive() || this._liveFor === cameraKey(dev);
      if (!on || this._replay) return false;
      if (customElements.get("ha-camera-stream")) return true;
      // Always live, and no other card loaded Home Assistant's player yet: the snapshot until it is there.
      this._loadPlayer ??= this._ensurePlayer(id).then((ok) => {
        if (ok) this._redraw();
      });
      return false;
    }

    // There is something to see: the camera answers, or its last picture is there.
    _camShown(id) {
      const s = this._s(id);
      return valid(s) || !!s?.attributes?.entity_picture;
    }

    _redraw() {
      this._lastDeps = null;
      this._update();
    }

    // Someone watches or talks: `auto_hide` waits until they are done (_stayOver).
    _inUse() {
      return !!this._full || !!this._liveFor || !!this._replay || !!this._hold || this._pipOn();
    }

    _stayOver() {
      if (this.isConnected && this._config?.auto_hide === true && !this._inUse()) this._syncAutoHide();
    }

    // How the camera switches between HD and SD, and which one it is on: { kind, q, … }, null when it cannot.
    // frigate: its sub-stream; pair: two cameras of the device; both for this browser alone. select: the camera's own
    // quality select, which changes the stream for every viewer.
    _quality(dev) {
      const id = dev.roles.camera;
      const own = this._fullQ ?? this._ownQuality();
      if (dbFrigate(this._hass, id, this._config)?.sd) return { kind: "frigate", q: own ?? "hd" };
      // Frigate reads the camera itself: its device's select would change nothing here
      const streams = dbIsFrigate(this._hass, id) ? null : cameraStreams(this._hass, id);
      if (streams?.hd && [streams.hd, streams.sd].every((e) => this._s(e) && !dbGone(this._s(e)))) return { kind: "pair", ...streams, q: own ?? (id === streams.sd ? "sd" : "hd") };
      const s = this._s(streams?.select);
      return s && !dbGone(s) ? { kind: "select", select: streams.select, q: String(s.state).toLowerCase() === "sd" ? "sd" : "hd" } : null;
    }

    _ownQuality() {
      if (this._ownQ === undefined) {
        this._ownQ = null;
        try {
          const q = localStorage.getItem(DB_QUALITY_KEY);
          if (q === "hd" || q === "sd") this._ownQ = q;
        } catch {
          // No storage: the camera's own, until it is switched
        }
      }
      return this._ownQ;
    }

    // The camera entity that plays, and its Frigate source when it comes straight from Frigate.
    _playing(dev) {
      const id = dev.roles.camera;
      const quality = this._quality(dev);
      return { id: quality?.kind === "pair" ? quality[quality.q] : id, frigate: dbFrigateSource(dbFrigate(this._hass, id, this._config), quality?.q === "sd") };
    }

    _setQuality(dev, q) {
      const now = this._quality(dev);
      if (!now || now.q === q) return;
      if (now.kind === "select") {
        // Picked in fullscreen: until it is left; the header's switch is the lasting one
        if (this._full) this._selectBefore ??= { entity_id: now.select, option: this._s(now.select).state };
        this._selectQuality(now.select, q);
        return;
      }
      if (this._full) this._fullQ = q;
      else {
        this._ownQ = q;
        try {
          localStorage.setItem(DB_QUALITY_KEY, q);
        } catch {
          // Not kept
        }
      }
      this._redraw();
    }

    _selectQuality(id, q) {
      const option = (this._s(id)?.attributes?.options ?? []).find((o) => String(o).toLowerCase() === q);
      if (option) this._call("select", "select_option", { entity_id: id, option });
    }

    // `fullscreen_quality` (HD by default; `same`: as in the card): on the way in, and back on the way out. In picture
    // in picture, back once its window closes: a new stream would close it.
    _fullQuality(on, dev) {
      if (on) {
        const q = String(this._config.fullscreen_quality ?? "hd").toLowerCase();
        const now = this._quality(dev);
        if (!now || now.q === q || !["hd", "sd"].includes(q)) return;
        if (now.kind !== "select") this._fullQ = q;
        else {
          this._selectBefore ??= { entity_id: now.select, option: this._s(now.select).state };
          this._selectQuality(now.select, q);
        }
        return;
      }
      if (this._pipOn()) return;
      this._fullQ = null;
      if (this._selectBefore) this._call("select", "select_option", this._selectBefore);
      this._selectBefore = null;
    }

    // ---- The live view, opened and closed --------------------------------

    // A tap on the snapshot opens the live view (#35), unless the camera is always live or `live_on_tap: false`.
    _tapLive(dev) {
      const taps = this._config.live_on_tap !== false || this._config.camera_view === "live";
      return !this._alwaysLive() && taps && this._allowed() && valid(this._s(dev.roles.camera));
    }

    // Opened by a tap on the camera, closed by its cross: back to the snapshot after LIVE_MAX_MS too, or a click
    // elsewhere on the page. Home Assistant's player is loaded first when no card loaded it yet; without it, the
    // camera's dialog opens as before.
    async _setLive(dev, on) {
      clearTimeout(this._liveTimer);
      const ask = (this._liveAsk = (this._liveAsk || 0) + 1);
      if (on) {
        const id = dev.roles.camera;
        if (!this._allowed()) return;
        const loaded = await this._ensurePlayer(id);
        // Taken back meanwhile: nothing starts
        if (!this._allowed() || ask !== this._liveAsk) return;
        if (!loaded) return this._moreInfo(id);
        this._replay = null;
        this._sound = undefined;
        this._liveFor = cameraKey(dev);
        this._liveLimit();
      } else {
        this._holdEnd();
        this._stopTalk();
        this._liveFor = null;
        if (this._full) await this._toggleFull(false);
      }
      this._redraw();
      this._stayOver();
    }

    // Watched in fullscreen or in picture in picture, or talking: not cut
    _liveLimit() {
      clearTimeout(this._liveTimer);
      this._liveTimer = setTimeout(() => {
        if (this._full || this._pipOn() || this._hold) this._liveLimit();
        else this._setLive(null, false);
      }, LIVE_MAX_MS);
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

    // The live player in its place, with the latest state of the camera; a new one after it was dropped.
    _syncStream(slot) {
      const { dev } = findDevice(this._hass, this._config);
      if (!dev) return;
      const fresh = !this._stream;
      if (fresh) {
        this._stream = document.createElement("db-camera-stream");
        // Home Assistant's player tells the microphone's state (off, connecting, on, denied): the button follows it,
        // and a microphone left on without a hold (a late permission) is turned off.
        rcOn(this._stream, "microphone-changed", (ev) => {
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
        rcOn(this._stream, "db-player", () => {
          clearTimeout(this._playerTimer);
          this._playerTimer = setTimeout(() => this._redraw(), 0);
        });
        // Live once the stream shows; Connecting… before its first frame, and again when it drops
        const stream = this._stream;
        this._plays = false;
        dbWatchPlay(
          stream,
          () => dbFindMedia(stream, "video") || dbFindMedia(stream, "img"),
          (on) => {
            if (stream !== this._stream || on === this._plays) return;
            this._plays = on;
            clearTimeout(this._playsTimer);
            this._playsTimer = setTimeout(() => this._redraw(), 0);
          },
        );
        // The browser refused to start it with its sound: it plays without, and the button says so.
        rcOn(this._stream, "db-muted", () => {
          this._sound = false;
          this._redraw();
        });
      }
      const { id, frigate } = this._playing(dev);
      this._stream.muted = this._quiet(dev);
      this._stream.fitMode = this._full ? "contain" : "cover";
      this._stream.hass = this._hass;
      this._stream.frigate = frigate;
      this._stream.stateObj = this._s(id);
      if (this._stream.parentNode !== slot) slot.appendChild(this._stream);
      this._checkTalk(id);
      this._syncView(slot);
      if (fresh) this._idle.wake();
    }

    // Opened by a tap, the live view has its sound (to hear the visitor); always live, it starts muted.
    _quiet(dev) {
      return this._sound === undefined ? this._liveFor !== cameraKey(dev) : !this._sound;
    }

    _dropStream() {
      if (!this._stream) return;
      this._holdEnd();
      this._stopTalk();
      this._dropTap();
      this._stream.remove();
      this._stream = this._mic = null;
      this._plays = false;
    }

    // ---- The picture: zoom, controls that fade, fullscreen ---------------

    // The zoom and the fading controls follow the picture's own element, kept from one drawing to the next, and while the
    // card is out of the page: one of each per element, as they listen on it.
    _syncView(slot) {
      const cam = slot.closest(".cam");
      if (cam !== this._camEl) {
        this._idle?.stop();
        this._camEl = cam;
        this._zoomIn = new DbVideoZoom(cam, slot, {
          full: () => !!this._full,
          shows: () => !!this._stream?.isConnected,
          changed: () => this._zoomBadge(),
          gesture: () => this._dropTap(),
        });
        this._idle = new DbVideoIdle(cam, { after: () => this._overlaySeconds() * 1000, busy: () => !!this._hold || !!this._popup });
      }
      this._zoomBadge();
      this.shadowRoot.querySelector("ha-card")?.classList.toggle("pfs", !!this._pseudo);
      this._topLayer(cam, !!this._pseudo);
    }

    _overlaySeconds() {
      const s = Number(this._config.overlay_timeout ?? DEFAULT_OVERLAY_SECONDS);
      return Number.isFinite(s) ? Math.max(0, s) : DEFAULT_OVERLAY_SECONDS;
    }

    // The zoom level: a tap on it goes back to the whole picture.
    _zoomBadge() {
      const badge = this._camEl?.querySelector(".unzoom");
      const k = this._zoomIn?.k ?? 1;
      if (!badge) return;
      if (badge.hidden !== (k === 1)) badge.hidden = k === 1;
      const text = `${k.toLocaleString(this._locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}×`;
      if (badge.textContent !== text) badge.textContent = text;
    }

    // A tap on the live picture: fullscreen and back; a double tap zooms in on that point, and back. A tap waits a
    // moment for a second one; the keyboard and assistive tools (detail 0) do not.
    _tapPicture(ev) {
      // The tap that brings the faded controls back does nothing else; a second one right after still zooms in
      const revealed = !!this._idle?.revealed && !!ev.detail;
      if (!ev.detail || !this._zoomIn) return this._toggleFull();
      // The end of a pinch or of a drag, not a tap
      if (this._zoomIn.moved) return;
      if (this._tap) {
        this._dropTap();
        this._zoomIn.toggle(ev.clientX, ev.clientY);
      } else
        this._tap = setTimeout(() => {
          this._tap = null;
          if (!revealed) this._toggleFull();
        }, DB_DOUBLE_TAP_MS);
    }

    _dropTap() {
      clearTimeout(this._tap);
      this._tap = null;
    }

    // Fullscreen: the browser's own on the picture, else (iPhone) the picture covering the screen, which stays awake.
    async _toggleFull(on) {
      if (on === undefined) {
        // A second click while the browser is still opening it: the same request
        if (this._opensFull) return;
        on = !this._full;
      }
      this._dropTap();
      // Fullscreen, in and out, starts from the whole picture
      if (this._zoomIn?.k > 1) this._zoomIn.reset();
      const { dev } = findDevice(this._hass, this._config);
      const cam = this._camEl;
      if (on) {
        if (!dev || !cam?.isConnected || !this._stream) return;
        this._back = dbKeepScroll(cam);
        this._full = true;
        this._pseudo = !(cam.requestFullscreen && document.fullscreenEnabled);
        if (!this._pseudo) {
          this._opensFull = true;
          const refused = await cam.requestFullscreen().then(
            () => false,
            () => true,
          );
          this._opensFull = false;
          // Closed meanwhile (the camera gone, the card left): the browser's too
          if (!this._full) {
            if (!refused) await document.exitFullscreen?.().catch(() => {});
            return;
          }
          this._pseudo = refused;
        }
        this._wake(true);
        this._fullQuality(true, dev);
      } else {
        const own = this._full && !this._pseudo;
        this._full = this._pseudo = false;
        if (cam) this._topLayer(cam, false);
        this._wake(false);
        this._fullQuality(false);
        this._backInPage();
        if (own && document.fullscreenElement) await document.exitFullscreen?.().catch(() => {});
      }
      this._idle?.wake();
      this._redraw();
      if (!this._full) this._back?.();
      this._stayOver();
    }

    // Out of fullscreen, the picture is back in the page, which may have closed up and scrolled the card out meanwhile:
    // the stream waits for the page to say where the card is now.
    _backInPage() {
      if (!this._offscreen) return;
      this._offscreen = false;
      clearTimeout(this._leaveTimer);
      this._leaveTimer = setTimeout(() => {
        this._offscreen = true;
        this._syncCamera();
      }, LIVE_LEAVE_MS);
    }

    // In a dashboard, an ancestor of the card (a section, a theme's transform or filter, containment) holds a fixed
    // element inside itself, as in the Home Assistant app on iPhone, where the browser's fullscreen is not offered. The
    // picture is raised to the top layer as a popover, which no ancestor confines; it stays in place in the page, so its
    // stream keeps playing.
    _topLayer(cam, on) {
      if (typeof cam?.showPopover !== "function") return;
      try {
        if (on) {
          if (cam.getAttribute("popover") !== "manual") cam.setAttribute("popover", "manual");
          if (!cam.matches(":popover-open")) cam.showPopover();
        } else if (cam.hasAttribute("popover")) {
          if (cam.matches(":popover-open")) cam.hidePopover();
          cam.removeAttribute("popover");
        }
      } catch {
        cam.removeAttribute("popover");
      }
    }

    _wake(on) {
      if (!on) {
        this._wakeLock?.release?.().catch?.(() => {});
        this._wakeLock = null;
        return;
      }
      globalThis.navigator?.wakeLock
        ?.request?.("screen")
        .then((lock) => {
          if (this._full) this._wakeLock = lock;
          else lock.release();
        })
        .catch(() => {});
    }

    _pipOn() {
      return !!this._stream && (!!this.shadowRoot.pictureInPictureElement || dbFindMedia(this._stream, "video")?.webkitPresentationMode === "picture-in-picture");
    }

    async _pip() {
      const video = dbFindMedia(this._stream, "video");
      if (!video) return;
      try {
        if (this._pipOn()) return await document.exitPictureInPicture();
        await video.requestPictureInPicture();
        // Its window closed: the stream stops if the card is out of sight, and gets the card's quality back
        rcOn(video, "leavepictureinpicture",
          () => {
            if (!this._full) this._fullQuality(false);
            this._redraw();
            this._stayOver();
          },
          { once: true },
        );
      } catch {
        // Not allowed (no user gesture, MJPEG): nothing to do
      }
    }

    // Left (another view, a conditional card hidden): everything back to the card's own state.
    _leaveView() {
      clearTimeout(this._liveTimer);
      clearTimeout(this._leaveTimer);
      clearTimeout(this._playerTimer);
      this._idle?.stop();
      if (this._zoomIn?.k > 1) this._zoomIn.reset();
      if (this._camEl) this._topLayer(this._camEl, false);
      this._liveFor = this._replay = null;
      this._full = this._pseudo = false;
      this._sound = undefined;
      this._wake(false);
      this._dropStream();
      this._fullQuality(false);
    }

    // ---- The second lens (ha-camera's, dual-lens.js) -----------------------

    // Over the picture, live or not; `on`: the card is on screen.
    _syncLens2(on) {
      const slot = this.shadowRoot.querySelector?.('[data-keep="lens2"]');
      if (!slot) {
        this._lens2?.stop();
        this._lens2?.el.remove();
        return;
      }
      const { dev } = findDevice(this._hass, this._config);
      const small = dev?.roles.small_lens;
      this._lens2 ??= new DbLensInset(this, { swap: () => this._swapLens(), fold: (fold) => this._foldLens(fold), url: (at) => this._lensStill(at) }, SECOND_LENS_MS);
      if (this._lens2.el.parentNode !== slot) slot.appendChild(this._lens2.el);
      const say = (k, vars) => this._t(k, vars);
      this._lens2.render(small ? dbLensName(say, this._hass, small, small === dev.roles.first_lens ? 1 : 2) : "", small && dbLensView(dev.roles.first_lens).fold, say);
      this._lens2.sync(on && !!small);
    }

    // Its still picture, `at` a time; null while it is unavailable
    _lensStill(at) {
      const s = this._s(findDevice(this._hass, this._config).dev?.roles.small_lens);
      return s && !dbGone(s) && s.attributes?.entity_picture ? freshUrl(s.attributes.entity_picture, at) : null;
    }

    _foldLens(fold) {
      dbLensView(findDevice(this._hass, this._config).dev.roles.first_lens, { fold });
      this._syncLens2(true);
      // The button pressed is gone: the focus goes to the one in its place
      this._lens2.el.querySelector(fold ? ".lpill" : ".inset").focus({ preventScroll: true });
    }

    // The other lens large, live if the first one was; the sound stays as it is
    async _swapLens() {
      const first = findDevice(this._hass, this._config).dev?.roles.first_lens;
      if (!first) return;
      if (this._pipOn()) await this._pip();
      this._holdEnd();
      this._stopTalk();
      this._dropTap();
      if (this._zoomIn?.k > 1) this._zoomIn.reset();
      dbLensView(first, { swap: !dbLensView(first).swap });
      this._redraw();
    }

    // ---- Talk ------------------------------------------------------------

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
      if (this._talkOk) this._redraw();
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

    // ---- Drawing ---------------------------------------------------------

    // Camera picture: a persistent <img> (or live stream element) kept through every render, see _placeCamera.
    _cameraSlot(dev) {
      const s = this._s(dev.roles.camera);
      if (!this._camShown(dev.roles.camera)) return `<div class="none">${svgIcon(ICONS.video_off)}<span>${esc(this._t(dbIsFrigate(this._hass, dev.roles.camera) ? "frigate_down" : "camera_unavailable"))}</span></div>`;
      const key = esc(cameraKey(dev));
      return this._liveView(dev) ? `<div class="stream" data-stream="${key}" data-keep="stream:${key}"></div>` : `<img data-cam="${esc(dev.roles.camera)}" alt="${esc(s.attributes?.friendly_name || "")}">`;
    }

    // "Hold to talk" (when the camera can take the microphone) and "Hold to open" (the door's opener, held
    // HOLD_OPEN_MS), on the live picture: they never fade.
    _liveControls(dev) {
      const out = [];
      if (this._talkOk && this._stream?.canTalk !== false && !this._bare.has("talk")) {
        const on = this._mic?.microphoneState === "on";
        out.push(`<button class="glass hold talk${on ? " on" : ""}" data-action="talk" aria-pressed="${on}">${svgIcon(ICONS.microphone)}<span>${esc(this._t("hold_talk"))}</span></button>`);
      }
      if (this._holdsOpen(dev)) {
        const opener = this._opener(dev);
        const s = this._s(opener);
        const busy = Date.now() - (this._opening || 0) < OPENING_MS;
        const off = !s || s.state === "unavailable";
        out.push(
          `<button class="glass hold open${busy ? " busy" : ""}${off ? " disabled" : ""}" data-action="hold_open" style="--hold:${HOLD_OPEN_MS}ms"${off ? ' aria-disabled="true"' : ""}>${svgIcon(domainOf(opener) === "lock" ? ICONS.lock_open : ICONS.door_open)}<span>${esc(this._t("hold_open"))}</span></button>`,
        );
      }
      return out.length ? `<div class="live-controls">${out.join("")}</div>` : "";
    }

    _holdsOpen(dev) {
      return !!this._opener(dev) && this._config.show_actions !== false && !this._bare.has("open");
    }

    // HD | SD: under the title, and over the picture in fullscreen.
    _qualitySeg(dev) {
      const now = this._quality(dev);
      if (!now) return "";
      const opt = (q) => `<button class="opt${now.q === q ? " on" : ""}" data-action="quality" data-quality="${q}" aria-pressed="${now.q === q}">${q.toUpperCase()}</button>`;
      return `<span class="seg" role="group" aria-label="${esc(this._t("quality"))}">${opt("hd")}${opt("sd")}</span>`;
    }

    // Under the title while the camera can be watched live on the card.
    _headSeg(dev) {
      const id = dev.roles.camera;
      const plays = this._config.camera_view === "live" || this._config.live_on_tap !== false;
      return this._showsCamera() && plays && id && valid(this._s(id)) ? this._qualitySeg(dev) : "";
    }

    _showsCamera() {
      return false;
    }

    _camera(dev, status) {
      if (this._replay) return this._replayBox();
      const live = this._liveView(dev);
      const det = status.key === "person" || status.key === "motion";
      const ringing = status.key === "ringing";
      const tap = this._tapLive(dev);
      const bare = this._bare;
      const name = this._s(dev.roles.camera)?.attributes?.friendly_name || this._t("opt_camera");
      const denied = !this._allowed();
      // A tap opens the live view, then fullscreen; `live_on_tap: false`, the camera's dialog as before.
      const target = live ? `data-action="picture" aria-pressed="${!!this._full}"` : tap ? 'data-action="live"' : denied ? 'aria-disabled="true"' : `data-entity="${esc(dev.roles.camera)}"`;
      const label = live ? this._t(this._full ? "exit_full" : "fullscreen") : tap ? this._t("view_live") : name;
      const btn = (action, icon, key, extra = "") => `<button class="glass vb" data-action="${action}" title="${esc(this._t(key))}" aria-label="${esc(this._t(key))}"${extra}>${svgIcon(icon)}</button>`;
      const quiet = this._quiet(dev);
      const own = this._liveFor === cameraKey(dev);
      const right = live
        ? [
            bare.has("sound") ? "" : btn("sound", quiet ? ICONS.volume_off : ICONS.volume_high, quiet ? "sound_on" : "sound_off"),
            globalThis.document?.pictureInPictureEnabled && !bare.has("pip") ? btn("pip", ICONS.pip, "pip") : "",
            own || this._full || bare.has("details") ? "" : btn("details", ICONS.info, "details", ` data-entity="${esc(dev.roles.camera)}"`),
            // The way out of fullscreen always shows
            this._full ? btn("full", ICONS.full_exit, "exit_full") : bare.has("full") ? "" : btn("full", ICONS.full, "fullscreen"),
            own && !this._full ? btn("live_close", ICONS.close, "back_snapshot") : "",
          ].join("")
        : "";
      const left = [
        live && !bare.has("live") ? (this._plays ? `<span class="glass badge live"><span class="dot"></span>${esc(this._t("live"))}</span>` : `<span class="glass badge">${esc(this._t("connecting"))}</span>`) : "",
        det ? `<span class="glass det ${status.cls}">${svgIcon(status.key === "person" ? ICONS.person : ICONS.motion)}${esc(status.text)}</span>` : "",
        live && this._full && !bare.has("quality") ? this._qualitySeg(dev) : "",
      ].join("");
      const notes = [
        ringing ? `<span class="glass banner">${svgIcon(ICONS.bell_ring)}<span>${esc(this._t("someone_at_door"))}</span></span>` : "",
        denied ? `<span class="glass fdown">${svgIcon(ICONS.video_off)}<span>${esc(this._t("live_denied"))}</span></span>` : "",
        // The native camera's picture, while it stands for the Frigate one
        dev.roles.frigate ? `<span class="glass fdown">${svgIcon(ICONS.alert)}<span>${esc(this._t("frigate_down"))}</span></span>` : "",
      ].join("");
      return `<div class="cam${ringing ? " ringing" : ""}${live ? " on" : ""}${this._full && live ? " full" : ""}${this._pseudo && live ? " pseudo" : ""}" role="button" tabindex="0" ${target} aria-label="${esc(label)}">
        ${this._cameraSlot(dev)}
        ${tap && !live ? `<span class="glass play">${svgIcon(ICONS.play)}</span>` : ""}
        ${live ? `<button class="glass unzoom" data-action="unzoom" title="${esc(this._t("zoom_reset"))}" aria-label="${esc(this._t("zoom_reset"))}" hidden></button>` : ""}
        ${dev.roles.small_lens ? '<div data-keep="lens2"></div>' : ""}
        ${left ? `<div class="tl">${left}</div>` : ""}
        ${right ? `<div class="tr">${right}</div>` : ""}
        <div class="low">${notes ? `<div class="notes">${notes}</div>` : ""}${live ? this._liveControls(dev) : ""}</div>
      </div>`;
    }

    // ---- Clicks ----------------------------------------------------------

    // The actions of the picture; true when it was one of them.
    _onCameraClick(action, el, ev, dev) {
      if (action === "live") this._setLive(dev, true);
      else if (action === "picture") this._tapPicture(ev);
      else if (action === "replay") this._openReplay(Number(el.dataset.ms));
      else if (action === "replay_close") this._closeReplay();
      else if (!["live_close", "full", "sound", "pip", "unzoom", "quality", "details", "lens_swap", "lens_fold", "lens_open"].includes(action)) return false;
      // Faded, a button cannot be pressed: the tap only brings it back
      else if (this._idle?.revealed && ev.detail && this._camEl?.contains(el)) return true;
      else if (action === "live_close") this._setLive(null, false);
      else if (action === "full") this._toggleFull();
      else if (action === "pip") this._pip();
      else if (action === "unzoom") this._zoomIn?.reset();
      else if (action === "quality") this._setQuality(dev, el.dataset.quality);
      else if (action === "lens_swap") this._swapLens();
      else if (action === "lens_fold") this._foldLens(true);
      else if (action === "lens_open") this._lens2.open();
      else if (action === "details") this._moreInfo(el.dataset.entity);
      else {
        this._sound = this._quiet(dev);
        this._redraw();
      }
      return true;
    }

    _moreInfo(entityId) {
      // A dialog opens under the fullscreen picture
      if (this._full) this._toggleFull(false);
      this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }));
    }

    // ---- Recordings (juju35/ha-camera#151) -------------------------------

    // Where the camera's recordings are: the folder set in `recordings`, else the camera's own storage with Tapo Cameras or Reolink.
    _recSource(dev) {
      const c = this._config;
      const entity = dev?.roles.camera;
      if (!entity || !this._hass?.callWS || c.recordings === false || (c.recordings_admin_only && this._hass.user?.is_admin === false)) return null;
      const found = [dev.roles.first_lens, dev.roles.camera, dev.roles.frigate, dev.roles.native].map((id) => id && dbRecAuto(this._hass, id)).find(Boolean);
      const storage = [dev.roles.camera, dev.roles.native].map((id) => dbRecStorage(this._hass, id)).find(Boolean);
      const recordings = dbRecConf(c.recordings) || found;
      return dbRecSources(this._hass, [{ key: cameraKey(dev), name: "", recordings, storage }], () => this._redraw())[0] ?? null;
    }

    // Folded at first, whatever `collapsed` says: nothing is asked before it is unfolded.
    _recSection(dev) {
      if (!this._recSource(dev)) return "";
      return `<div>${this._sectionTitle("recordings", ICONS.film, this._t("rec_title"))}${this._isCollapsed("recordings") ? "" : '<div class="rec" data-keep="recordings"></div>'}</div>`;
    }

    _isCollapsed(key) {
      if (this._toggled?.has(key)) return this._toggled.get(key);
      const c = this._config.collapsed ?? DEFAULT_COLLAPSED;
      return key === "recordings" || (Array.isArray(c) ? c : [c]).includes(key);
    }

    // The recordings in their places: the section's timeline, the replay of a ring.
    _syncRecs() {
      const { dev } = findDevice(this._hass, this._config);
      const place = (name, selector, make) => {
        const slot = this.shadowRoot.querySelector?.(selector);
        if (!slot) {
          this[name]?.remove();
          this[name] = null;
          return;
        }
        const source = this._recSource(dev);
        if (!source) return;
        this[name] ??= make();
        const c = this._config.recordings;
        this[name].toggleAttribute("still", this._config.animations === false);
        this[name].setup({ sources: [source], options: c && typeof c === "object" ? c : {}, lang: this._locale(), t: (k, vars) => this._t(k, vars) });
        if (this[name].parentNode !== slot) slot.appendChild(this[name]);
        this[name].hass = this._hass;
      };
      const element = (live) => {
        const el = document.createElement("db-recordings");
        rcOn(el, "db-recordings-live", live);
        return el;
      };
      place("_recs", '[data-keep="recordings"]', () =>
        element(() => {
          this._toggled = new Map(this._toggled).set("recordings", true);
          this._update();
          this.shadowRoot.querySelector(".cam")?.scrollIntoView?.({ block: "nearest", behavior: this._config.animations === false ? "auto" : "smooth" });
        }),
      );
      place("_replayer", ".replay-slot", () => {
        const el = element(() => {
          const now = findDevice(this._hass, this._config).dev;
          this._closeReplay();
          if (now && this._tapLive(now)) this._setLive(now, true);
        });
        el.solo = this._replay;
        return el;
      });
    }

    // A ring's recording, in the camera's place.
    _replayBox() {
      return `<div class="replay"><div class="replay-slot" data-keep="replay:${esc(this._replay.clip.id)}:${this._replay.offset}"></div><button class="glass vb" data-action="replay_close" title="${esc(this._t("back_snapshot"))}" aria-label="${esc(this._t("back_snapshot"))}">${svgIcon(ICONS.close)}</button></div>`;
    }

    _openReplay(ms) {
      const hit = dbRingClip(this._hass, this._clips?.days, ms);
      if (!hit?.clip) return;
      this._holdEnd();
      this._stopTalk();
      this._liveFor = null;
      this._replayer?.remove();
      this._replayer = null;
      this._replay = { ...hit, ms };
      this._redraw();
      this.shadowRoot.querySelector(".replay")?.scrollIntoView?.({ block: "nearest", behavior: this._config.animations === false ? "auto" : "smooth" });
    }

    _closeReplay() {
      this._replay = null;
      this._redraw();
      this._stayOver();
    }

    // The button of a ring in the history: its recording, "Not filmed", or nothing when it is not known.
    _ringCell(ms) {
      const hit = dbRingClip(this._hass, this._clips?.days, ms);
      if (hit === "none") return `<span class="rel">${esc(this._t("not_filmed"))}</span>`;
      if (!hit) return null;
      const on = this._replay?.ms === ms;
      return `<button class="btn play-ring${on ? " on" : ""}" data-action="replay" data-ms="${ms}" aria-pressed="${on}">${svgIcon(ICONS.play)}<span>${esc(this._t("replay"))}</span></button>`;
    }

    // The recordings of the days of the rings listed: read once the history is unfolded and the card on screen, then
    // every DB_CLIPS_REFETCH_MS, and when a new ring has had time to be written.
    _loadClips(rings) {
      const { dev } = findDevice(this._hass, this._config);
      const source = this._recSource(dev);
      if (!source) {
        this._clips = null;
        return;
      }
      if (!rings.length || this._offscreen || document.hidden || this._clipsAsked) return;
      const now = Date.now();
      const key = `${source.path}|${this._config.history_hours}`;
      const age = now - (this._clips?.at ?? 0);
      const fresh = rings.some((ms) => ms > (this._clips?.at ?? 0) - 120000 && now - ms > 120000);
      if (this._clips?.key === key && age < (fresh ? 60000 : DB_CLIPS_REFETCH_MS)) return;
      this._clipsAsked = true;
      dbRingDays(this._hass, source, rings)
        .catch(() => null)
        .then((days) => {
          this._clipsAsked = false;
          // Not answered (Home Assistant still starting…): asked again after a minute
          this._clips = { key, at: days ? now : now - DB_CLIPS_REFETCH_MS + 60000, days: days ?? this._clips?.days ?? new Map() };
          this._redraw();
        });
    }
  };
