// Which streams, which camera behind Frigate, which recording for a ring; and what the editor writes of it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const lib = load();
const ent = (id, device_id, platform, more = {}) => ({ entity_id: id, device_id, platform, ...more });
const make = (list, devices, states = {}) => ({
  entities: Object.fromEntries(list.map((e) => [e.entity_id, e])),
  devices: Object.fromEntries(Object.entries(devices).map(([id, d]) => [id, { id, ...d }])),
  states: Object.fromEntries(list.map((e) => [e.entity_id, { entity_id: e.entity_id, state: "idle", attributes: {}, ...states[e.entity_id] }])),
});
const plain = (v) => JSON.parse(JSON.stringify(v ?? null));

test("HD and SD: two cameras of the device, or its select; never a snapshot, a package or another camera", () => {
  const streams = (list, id, states) => plain(lib.cameraStreams(make(list, { d: { name: "High street" } }, states), id));
  const cams = (...names) => names.map((n) => ent(`camera.high_street_${n}`, "d", "x"));
  const id = (n) => `camera.high_street_${n}`;
  assert.deepEqual(streams(cams("snapshots_clear", "fluent", "clear"), id("fluent")), { hd: id("clear"), sd: id("fluent") });
  assert.deepEqual(streams(cams("low_resolution_channel", "medium_resolution_channel", "high_resolution_channel"), id("high_resolution_channel")), { hd: id("high_resolution_channel"), sd: id("medium_resolution_channel") });
  assert.equal(streams(cams("clear", "fluent", "package"), id("package")), null);
  assert.equal(streams(cams("live", "clear"), id("live")), null, "no SD stream");
  assert.equal(streams([ent("camera.high_street", "d", "x")], "camera.high_street"), null, "the device's name says nothing");
  assert.deepEqual(streams([ent("camera.c", "d", "x"), ent("select.q", "d", "x")], "camera.c", { "select.q": { state: "HD", attributes: { options: ["HD", "SD"] } } }), { select: "select.q" });
  assert.equal(streams([ent("camera.c", "d", "x"), ent("select.q", "d", "x")], "camera.c", { "select.q": { state: "a", attributes: { options: ["a"] } } }), null);
});

const pair = (states) =>
  make(
    [
      ent("camera.bell", "d", "reolink"),
      ent("binary_sensor.bell_visitor", "d", "reolink"),
      ent("binary_sensor.bell_motion", "d", "reolink"),
      ent("button.bell_open_gate", "d", "reolink"),
      ent("camera.porch", "f", "frigate"),
      ent("binary_sensor.porch_motion", "f", "frigate"),
    ],
    { d: { name: "Bell", area_id: "a" }, f: { name: "Porch", area_id: "a" } },
    states,
  );
const roles = (hass, config) => lib.findDevice(hass, config).dev.roles;
const gone = { state: "unavailable" };

test("Frigate: the doorbell's own camera completes it, and stands for it; a door never comes from a guess", () => {
  const guessed = roles(pair(), { device: "f" });
  assert.deepEqual([guessed.camera, guessed.native, guessed.doorbell, guessed.motion, guessed.opener], ["camera.porch", "camera.bell", "binary_sensor.bell_visitor", "binary_sensor.porch_motion", undefined]);
  assert.equal(roles(pair(), { device: "f", controls_from: "camera.bell" }).opener, "button.bell_open_gate");
  assert.equal(roles(pair(), { device: "f", controls_from: false }).native, undefined);
  const own = roles(pair(), { device: "d", camera: "camera.porch" });
  assert.deepEqual([own.camera, own.native, own.opener, own.frigate], ["camera.porch", "camera.bell", "button.bell_open_gate", undefined]);
  const down = roles(pair({ "camera.porch": gone, "binary_sensor.porch_motion": gone }), { device: "f" });
  assert.deepEqual([down.camera, down.frigate, down.motion], ["camera.bell", "camera.porch", "binary_sensor.bell_motion"]);
  const both = roles(pair({ "camera.porch": gone, "camera.bell": gone }), { device: "f" });
  assert.deepEqual([both.camera, both.frigate], ["camera.porch", undefined]);
  assert.equal(roles(pair(), { device: "d" }).native, undefined, "not a Frigate camera");
});

test("the recording of a ring: started just before or just after it, by Home Assistant's clock", () => {
  const hass = { config: { time_zone: "Asia/Tokyo" } };
  const day = "2026-11-14"; // 00:30:10 in Tokyo
  const ring = Date.parse("2026-11-13T15:30:10Z");
  const at = 1810;
  const find = (clips, now = ring + 3600000) => plain(lib.dbRingClip(hass, new Map([[day, clips]]), ring, now));
  assert.deepEqual(find([{ start: at - 30, end: at + 10 }]), { clip: { start: at - 30, end: at + 10 }, offset: 25 });
  assert.equal(find([{ start: at + 8, end: at + 60 }]).offset, 0);
  assert.equal(find([{ start: at - 60, end: at - 20 }]), "none");
  assert.equal(find([{ start: at + 60, end: at + 90 }]), "none");
  assert.equal(find([{ start: at - 60, end: at - 20 }], ring + 60000), null, "its recording may still be written");
  assert.equal(find([]), null, "nothing said of a day that is not there");
});

test("the editor writes only what differs from the defaults", () => {
  const ed = new lib.DoorbellCardEditor();
  const out = [];
  ed.dispatchEvent = (ev) => out.push(plain(ev.detail.config));
  ed.setConfig({ device: "d" });
  ed.hass = { ...pair(), language: "en" };
  const { data } = ed._form;
  const change = (more) => ed._form.listeners["value-changed"]({ stopPropagation() {}, detail: { value: { ...data, ...more } } });
  change({});
  change({ frigate: { ...data.frigate, player: "frigate" }, overlay_timeout: 0, fullscreen_quality: "same", recordings: "/media/door" });
  change({ frigate: { ...data.frigate, sd_stream: "" } });
  assert.deepEqual(out, [
    { device: "d" },
    { device: "d", frigate: { player: "frigate" }, overlay_timeout: 0, fullscreen_quality: "same", recordings: "/media/door" },
    { device: "d", frigate: { sd_stream: "" } },
  ]);
  const flat = (s) => s.flatMap((f) => (f.schema ? flat(f.schema) : [f]));
  for (const f of flat(ed._form.schema)) assert.doesNotMatch(ed._form.computeLabel(f), /^opt_/, f.name);
});

test("every string of the recordings and of the camera exists", async () => {
  const { doorbellCardSource } = await import("./source.mjs");
  const keys = new Set([...doorbellCardSource.matchAll(/['"](rec_[a-z_]+|(?:help|opt)_[a-z_]+)['"]/g)].map((m) => m[1]));
  assert.deepEqual([...keys].filter((k) => !(k in lib.STRINGS.en)), []);
});
