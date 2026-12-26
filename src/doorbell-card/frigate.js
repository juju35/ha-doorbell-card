// ---------------------------------------------------------------------------
// Frigate (as on ha-camera)
// ---------------------------------------------------------------------------
import { domainOf } from "./helpers.js";

export const dbGone = (s) => !s || s.state === "unavailable";
export const dbIsFrigate = (hass, id) => {
  const at = hass?.states?.[id]?.attributes ?? {};
  const platform = hass?.entities?.[id]?.platform;
  return platform ? platform === "frigate" : !!(at.camera_name && at.client_id);
};

// The native camera (Tapo…) a Frigate camera reads, as on ha-camera: `controls_from`, else the only camera of its area
// that does not come from Frigate, else the one of its area (or anywhere, without an area) with its name.
export const dbKey = (name) => String(name ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
export const dbNativeSeen = new Map();
export const dbNative = (hass, id, config = {}) => {
  if (!id || config.controls_from === false || !dbIsFrigate(hass, id)) return null;
  if (config.controls_from) return hass.states?.[config.controls_from] ? config.controls_from : null;
  const reg = hass.entities ?? {};
  const dev = (e) => hass.devices?.[e?.device_id];
  // A child device (Home Assistant 2026.12) without an area of its own: its parent's
  const area = (e) => e?.area_id || dev(e)?.area_id || hass.devices?.[dev(e)?.parent_device_id]?.area_id || null;
  const name = (e, n) => e?.name || dev(e)?.name_by_user || dev(e)?.name || hass.states[n]?.attributes?.friendly_name || n;
  const natives = Object.keys(reg).filter((n) => domainOf(n) === "camera" && !reg[n].hidden && hass.states[n] && !dbIsFrigate(hass, n) && !/_sd_stream$/.test(n));
  const where = area(reg[id]);
  const near = where ? natives.filter((n) => area(reg[n]) === where) : [];
  const up = hass.states[id] && !dbGone(hass.states[id]);
  const among = near.length ? near : natives;
  let found = near.length === 1 ? near[0] : null;
  // Frigate's own name goes with Frigate: the pair found while it was there, then the entity's id, which comes from it,
  // then its name in Home Assistant
  for (const own of [hass.states[id]?.attributes?.camera_name, up ? null : dbNativeSeen.get(id), id.replace(/^camera\./, ""), name(reg[id], id)]) {
    if (found) break;
    const named = own ? among.filter((n) => n === own || dbKey(name(reg[n], n)) === dbKey(own)) : [];
    if (named.length === 1) found = named[0];
  }
  if (found && up) dbNativeSeen.set(id, found);
  return found;
};

// The `frigate:` options. player: auto (Home Assistant's player, which the Frigate integration already connects to
// Frigate's go2rtc; Frigate's own sub-stream, sd_stream, for SD), frigate (always Frigate's go2rtc, through the
// integration's proxy) or home_assistant (never). instance: the Frigate client id, else the camera's own.
export const DB_FRIGATE_DEFAULTS = { player: "auto", sd_stream: "{camera}_sub", instance: "" };
export const DB_PLAYERS = ["auto", "frigate", "home_assistant"];
// The streams of a Frigate camera played straight from Frigate: { path, hd, sd }, a null one by Home Assistant's player.
// Null for the other cameras.
export const dbFrigate = (hass, id, config) => {
  if (!dbIsFrigate(hass, id)) return null;
  const at = hass.states?.[id]?.attributes ?? {};
  const fc = { ...DB_FRIGATE_DEFAULTS, ...config?.frigate };
  if (fc.player === "home_assistant") return null;
  const name = at.camera_name || id.replace(/^camera\./, "");
  return {
    path: `/api/frigate/${encodeURIComponent(fc.instance || at.client_id || "frigate")}/webrtc/api/ws`,
    hd: fc.player === "frigate" ? name : null,
    sd: fc.sd_stream ? String(fc.sd_stream).replace("{camera}", name) : null,
  };
};
// What DbCameraStream plays from Frigate, or null: Home Assistant's player.
export const dbFrigateSource = (frigate, sd) => {
  const stream = (sd && frigate?.sd) || frigate?.hd;
  return stream ? { key: `${frigate.path}?src=${stream}`, path: frigate.path, stream } : null;
};
// A Frigate camera's stream straight from Frigate's go2rtc: WebRTC negotiated over go2rtc's WebSocket, through the
// Frigate integration's proxy, on a path signed by Home Assistant (a browser WebSocket carries no token). A session
// that brings no picture within DB_FRIGATE_TIMEOUT_MS says so (db-frigate-failed): Home Assistant's player instead.
export const DB_FRIGATE_TIMEOUT_MS = 15000;
// The sources that brought no picture → when, left out for DB_FRIGATE_FORGET_MS, then until the stream starts again: the
// player that took over is never cut to try Frigate once more
export const DB_FRIGATE_FORGET_MS = 300000;
export const dbFrigateFailed = new Map();
export const dbFrigateForget = () => {
  for (const [key, at] of dbFrigateFailed) if (Date.now() - at > DB_FRIGATE_FORGET_MS) dbFrigateFailed.delete(key);
};
export class DbFrigatePlayer extends HTMLElement {
  static elementProperties = new Map([["hass", {}]]);

  constructor() {
    super();
    this._video = document.createElement("video");
    this._video.muted = true;
    this._video.autoplay = true;
    this._video.playsInline = true;
    this._video.setAttribute("playsinline", "");
    this._video.style.cssText = "display: block; width: 100%; height: 100%; max-height: var(--video-max-height, none);";
    this._video.addEventListener("loadeddata", () => this._loaded());
    this._run = 0;
    this._apply();
  }

  get hass() {
    return this._hass;
  }
  set hass(v) {
    this._hass = v;
    if (this.isConnected && !this._pc && !this._starting && !this._failed) this._start();
  }
  get source() {
    return this._source;
  }
  set source(v) {
    this._source = v;
  }
  get muted() {
    return this._video.muted;
  }
  set muted(v) {
    this._video.muted = !!v;
  }
  set posterUrl(v) {
    if (v) this._video.poster = v;
  }
  get updateComplete() {
    return Promise.resolve(true);
  }

  get fitMode() {
    return this._fit;
  }
  set fitMode(v) {
    this._fit = v;
    this._apply();
  }

  _apply() {
    this._video.style.objectFit = this._fit || "contain";
  }

  connectedCallback() {
    if (!this._video.isConnected) this.append(this._video);
    this._start();
  }

  disconnectedCallback() {
    this._close();
  }

  _close() {
    this._run++;
    // A session given up while its path was being signed: the next one may start
    this._starting = false;
    clearTimeout(this._timer);
    this._timer = null;
    if (this._ws) {
      this._ws.onopen = this._ws.onmessage = this._ws.onerror = this._ws.onclose = null;
      try {
        this._ws.close();
      } catch (_e) {
        // already closed
      }
    }
    this._ws = null;
    this._pc?.close();
    this._pc = null;
    this._video.srcObject = null;
    // Put back on the page, its picture is waited for again: _loaded() then stops the new timer
    this._shown = false;
  }

  _fail() {
    if (this._failed) return;
    this._failed = true;
    this._close();
    this.dispatchEvent(new Event("db-frigate-failed", { bubbles: true }));
  }

  _loaded() {
    if (this._shown) return;
    this._shown = true;
    clearTimeout(this._timer);
    const media = this._video.srcObject;
    this.dispatchEvent(new Event("load", { bubbles: true, composed: true }));
    this.dispatchEvent(
      new CustomEvent("streams", {
        detail: { hasAudio: !!media?.getAudioTracks?.().length, hasVideo: true },
        bubbles: true,
        composed: true,
      }),
    );
  }

  // A browser may refuse to start a video with its sound (Safari, once the tap is too far): without it, then, and says so
  _play() {
    this._video.play()?.catch((err) => {
      if (err?.name !== "NotAllowedError" || this._video.muted) return;
      this._video.muted = true;
      this._video.play()?.catch(() => {});
      this.dispatchEvent(new Event("db-muted", { bubbles: true }));
    });
  }

  async _start() {
    const src = this._source;
    if (!this._hass?.callWS || !src || this._pc || this._starting || this._failed || !this.isConnected) return;
    if (typeof RTCPeerConnection !== "function" || typeof WebSocket !== "function") {
      this._fail();
      return;
    }
    this._starting = true;
    const run = ++this._run;
    // An answer that comes late, for a session closed since (moved in the page), says nothing of the new one
    const fail = () => run === this._run && this._fail();
    this._timer = setTimeout(fail, DB_FRIGATE_TIMEOUT_MS);
    try {
      const { path } = await this._hass.callWS({
        type: "auth/sign_path",
        path: `${src.path}?src=${encodeURIComponent(src.stream)}`,
        expires: 300,
      });
      if (run !== this._run) return;
      const http = this._hass.hassUrl ? this._hass.hassUrl(path) : new URL(path, location.href).href;
      const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      this._pc = pc;
      pc.addTransceiver("video", { direction: "recvonly" });
      pc.addTransceiver("audio", { direction: "recvonly" });
      const media = new MediaStream();
      pc.ontrack = (ev) => {
        media.addTrack(ev.track);
        if (this._video.srcObject === media) return;
        this._video.srcObject = media;
        this._play();
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") fail();
      };
      const ws = new WebSocket(http.replace(/^http/, "ws"));
      this._ws = ws;
      const send = (type, value) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type, value }));
      };
      pc.onicecandidate = (ev) => send("webrtc/candidate", ev.candidate ? ev.candidate.candidate : "");
      ws.onopen = async () => {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          send("webrtc/offer", offer.sdp);
        } catch (_e) {
          fail();
        }
      };
      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch (_e) {
          return;
        }
        if (msg.type === "webrtc/answer") pc.setRemoteDescription({ type: "answer", sdp: msg.value }).catch(fail);
        else if (msg.type === "webrtc/candidate" && msg.value) pc.addIceCandidate({ candidate: msg.value, sdpMid: "0" }).catch(() => {});
        else if (msg.type === "error") fail();
      };
      ws.onerror = fail;
      // go2rtc keeps the socket open for the session: closed before the picture, the stream is not there
      ws.onclose = () => {
        if (!this._shown) fail();
      };
    } catch (_e) {
      fail();
    } finally {
      if (run === this._run) this._starting = false;
    }
  }
}
if (!customElements.get("db-frigate-player")) customElements.define("db-frigate-player", DbFrigatePlayer);
