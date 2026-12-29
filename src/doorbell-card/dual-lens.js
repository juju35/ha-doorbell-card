// ── Dual lens cameras (ha-camera's) ──────────────────────────────────────────
// Two lenses of one camera (Tapo's C840, Reolink's Duo, TrackMix…), each with its camera entity: one large and live, the
// other one a small still picture over it. Home Assistant 2026.12 gives each lens of a Reolink camera a child device;
// before, and with Tapo Cameras, the lenses share the camera's device and their entity ids or keys tell them apart.
// A doorbell's own second lens is the one that looks down at the parcels (UniFi Protect's package camera).
import { ICONS } from "./constants.js";
import { domainOf, svgIcon } from "./helpers.js";

const dbParent = (hass, device) => hass.devices?.[device]?.parent_device_id || null;
// The cameras of the registry and what is known of their lenses, read once until the registry changes: asked at every
// state of the home
const dbLensIndex = new WeakMap();
const dbLenses = (hass) => {
  let index = dbLensIndex.get(hass.entities);
  if (!index || index.devices !== hass.devices) {
    index = { devices: hass.devices, cameras: Object.values(hass.entities).filter((e) => e.entity_id.startsWith("camera.") && !e.hidden), lens: new Map() };
    dbLensIndex.set(hass.entities, index);
  }
  return index;
};

// Which lens a camera entity is: { group: the camera's device, n, kind: wide | tele | package | null, name }, null for an ordinary one
export const dbLensOf = (hass, id) => {
  if (!hass?.entities) return null;
  const { lens } = dbLenses(hass);
  if (!lens.has(id)) lens.set(id, dbReadLens(hass, id));
  return lens.get(id);
};
const dbReadLens = (hass, id) => {
  const entry = hass?.entities?.[id];
  const device = entry?.device_id;
  if (!device || !id.startsWith("camera.")) return null;
  const dev = hass.devices?.[device];
  const parent = dbParent(hass, device);
  const nth = parent && (dev.identifiers ?? []).map((i) => /_lens(\d+)$/.exec(String(i[1]))).find(Boolean);
  if (nth) {
    const text = `${id} ${dev.name ?? ""}`;
    const kind = /wide/i.test(text) ? "wide" : /tele|track/i.test(text) ? "tele" : null;
    const whole = hass.devices[parent]?.name ?? "";
    // Neither word in it: Home Assistant's own name of the lens, in the user's language
    return { group: parent, n: Number(nth[1]), kind, name: kind ? "" : (dev.name_by_user || dev.name || "").replace(whole, "").trim() };
  }
  const own = /_lens_(\d+)(_|$)/.exec(id);
  if (own) return { group: device, n: Number(own[1]), kind: null, name: "" };
  // Named in the user's language, the key alone tells it (Reolink: main_lens_1)
  const keyed = /_lens_(\d+)(_|$)/.exec(entry.translation_key ?? "");
  if (keyed) return { group: device, n: Number(keyed[1]), kind: null, name: "" };
  // A telephoto camera beside the camera's own: Tapo Cameras (telephoto), Reolink's streams (telephoto_*, autotrack_* before)
  const parcels = entry.platform === "unifiprotect";
  if (!parcels && !["reolink", "tapo_cameras"].includes(entry.platform)) return null;
  const second = (e) => (parcels ? /_package(_camera)?$/.test(e) : /^(telephoto|autotrack)(_|$)/.test(hass.entities[e]?.translation_key ?? ""));
  if (second(id)) return { group: device, n: 1, kind: parcels ? "package" : "tele", name: "" };
  const beside = dbLenses(hass).cameras.some((e) => e.device_id === device && second(e.entity_id));
  return beside ? { group: device, n: 0, kind: "wide", name: "" } : null;
};

// The camera entity of the other lens: of the same stream (Clear, Fluent) when it has it, else its first one
export const dbOtherLens = (hass, id) => {
  const lens = dbLensOf(hass, id);
  if (!lens) return null;
  // Its stream, by its key (Reolink: main, ext, sub), else by its entity id
  const stream = (e) => {
    const key = /(?:^|_)(main|ext|sub)(?:_|$)/.exec(hass.entities[e]?.translation_key ?? "")?.[1];
    return key ?? { clear: "main", balanced: "ext", fluent: "sub" }[/_(clear|balanced|fluent)(_|$)/.exec(e)?.[1]];
  };
  const others = dbLenses(hass)
    .cameras.filter((e) => !/snapshot/.test(`${e.entity_id} ${e.translation_key ?? ""}`) && hass.states[e.entity_id])
    .map((e) => ({ id: e.entity_id, lens: dbLensOf(hass, e.entity_id) }))
    .filter((e) => e.lens?.group === lens.group && e.lens.n !== lens.n);
  const n = Math.min(...others.map((e) => e.lens.n));
  const same = others.filter((e) => e.lens.n === n);
  return (same.find((e) => stream(e.id) === stream(id)) ?? same[0])?.id ?? null;
};

// What is said of a lens; `n`: the first or the second one, `say(key, vars)`: the words
export const dbLensName = (say, hass, id, n) => {
  const lens = dbLensOf(hass, id);
  return lens?.kind ? say(`lens_${lens.kind}`) : lens?.name || say("lens_nth", { n });
};

// ── What this browser shows of each camera: { swap, fold } by its first lens ──
const DB_LENS_KEY = "doorbell-card-lenses";
let dbLensKept = null;
export const dbLensView = (id, change) => {
  if (!dbLensKept) {
    try {
      dbLensKept = JSON.parse(localStorage.getItem(DB_LENS_KEY)) ?? {};
    } catch {
      dbLensKept = {};
    }
  }
  if (change) {
    dbLensKept[id] = { ...dbLensKept[id], ...change };
    try {
      localStorage.setItem(DB_LENS_KEY, JSON.stringify(dbLensKept));
    } catch {
      // No storage: until the page reloads
    }
  }
  return dbLensKept[id] ?? {};
};

// The roles of a dual lens camera with one lens large: `camera` that one, `small_lens` the other, `first_lens` the one
// they are kept by. `second_lens` in the config: the other lens (a camera entity), or false for none; found by itself
// otherwise, but for a Frigate camera.
export const dbLensRoles = (hass, config, roles, frigate) => {
  const asked = config.second_lens;
  if (!roles.camera || asked === false || asked === "none") return roles;
  const pair = [roles.camera, asked || (frigate ? null : dbOtherLens(hass, roles.camera))];
  if (!hass.states?.[pair[1]] || domainOf(pair[1]) !== "camera" || pair[0] === pair[1]) return roles;
  // Found: the first lens (the wide one) is the large one, unless the camera was set by hand
  if (!asked && !config.camera && dbLensOf(hass, pair[1]).n < dbLensOf(hass, pair[0]).n) pair.reverse();
  const [first_lens] = pair;
  if (dbLensView(first_lens).swap) pair.reverse();
  return { ...roles, camera: pair[0], small_lens: pair[1], first_lens };
};

// Under this width, the picture has no room for the small one: its button alone (the same width in the stylesheet)
export const DB_LENS_ROOM = 340;
const DB_LENS_HOLD_MS = 500;

// The second lens over the picture: a still one, taken again every `every` ms while it shows, a button that folds it
// and the pill that is left then.
export class DbLensInset {
  // `on`: { swap(), fold(folded), url(at) }
  constructor(cam, on, every) {
    this._cam = cam;
    this._on = on;
    this._every = every;
    this.el = document.createElement("div");
    this.el.className = "lens2";
    this.el.hidden = true;
    // Its own: left in its place when the card is drawn again (rcMorph)
    this.el.setAttribute("data-rc-own", "");
    this.el.innerHTML =
      `<button class="inset" data-action="lens_swap"><img alt="" draggable="false">${svgIcon(ICONS.video_off)}<span class="lname"></span></button>` +
      `<button class="glass vb lfold" data-action="lens_fold">${svgIcon(ICONS.minus)}</button>` +
      `<button class="glass lpill" data-action="lens_open">${svgIcon(ICONS.camera_switch)}<span></span></button>`;
    this._img = this.el.querySelector("img");
    for (const type of ["load", "error"]) this._img.addEventListener(type, () => this.el.classList.toggle("ko", type === "error"));
  }

  // `name`: the small lens' (none: no second lens); `say(key, vars)`: the words
  render(name, folded, say) {
    this.el.hidden = !name;
    if (!name) return;
    this.el.classList.toggle("folded", !!folded);
    const words = ["lens_swap", "lens_fold", "lens_open"].map((key) => say(key, { l: name }));
    // Drawn again with the same words: nothing is written
    if (this._said === words.join("|")) return;
    this._said = words.join("|");
    this.el.querySelector(".lname").textContent = name;
    this.el.querySelector(".lpill > span").textContent = name;
    for (const [i, cls] of ["inset", "lfold", "lpill"].entries()) {
      const b = this.el.querySelector(`.${cls}`);
      b.title = words[i];
      b.setAttribute("aria-label", b.title);
    }
  }

  // Taken again when it is time; `on`: the picture is on screen. Folded, or without room, nothing is asked.
  sync(on) {
    this._shown = on;
    if (!on || !(this._img.parentElement.offsetWidth > 0)) {
      clearInterval(this._timer);
      this._timer = null;
      this._at = null;
      return;
    }
    this._at ??= Date.now();
    this._timer ??= setInterval(() => {
      // The last one is still on its way (a slow camera)
      if (!this._img.complete) return;
      this._at = Date.now();
      this.sync(this._cam.isConnected);
    }, this._every);
    const url = this._on.url(this._at);
    this.el.classList.toggle("off", !url);
    if (url && this._img.getAttribute("src") !== url) this._img.setAttribute("src", url);
  }

  // A new width: room for the picture, or no longer
  resized() {
    if (this._shown) this.sync(true);
  }

  stop() {
    this.sync(false);
    clearTimeout(this._hold);
  }

  // The pill held: the lenses swap without opening it
  press() {
    this._held = false;
    const abort = new AbortController();
    const end = () => {
      abort.abort();
      clearTimeout(this._hold);
    };
    this._hold = setTimeout(() => {
      this._held = true;
      this._on.swap();
    }, DB_LENS_HOLD_MS);
    for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, end, { signal: abort.signal, capture: true });
  }

  // A tap on the pill: the small picture again, or the other lens where there is no room for it
  open() {
    if (this._held) this._held = false;
    else if (this._cam.clientWidth < DB_LENS_ROOM) this._on.swap();
    else this._on.fold(false);
  }
}
