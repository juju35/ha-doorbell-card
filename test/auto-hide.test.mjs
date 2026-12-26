import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { devices, entities, FRONT, GATE, NOW, states } from "../scripts/mock-states.mjs";
import { load } from "./load.mjs";

// auto_hide (#38): the clock and the timers are node:test's mock timers, so that the cooldown can be run through.
let lib;
beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: NOW });
  lib = load({ now: () => Date.now() });
});
afterEach(() => mock.timers.reset());

const clone = (v) => JSON.parse(JSON.stringify(v));
const makeHass = (overrides = {}) => {
  const s = clone(states);
  for (const [id, o] of Object.entries(overrides)) s[id] = { ...s[id], ...o, attributes: { ...s[id]?.attributes, ...o.attributes } };
  return { states: s, entities, devices, language: "en", locale: { language: "en" }, callService: () => Promise.resolve(), callWS: () => Promise.resolve({}) };
};
const iso = () => new Date(Date.now()).toISOString();
const mount = (Cls, config, hass = makeHass()) => {
  const card = new Cls();
  card.style = {};
  card.setConfig({ type: "custom:x", ...config });
  card.hass = hass;
  return card;
};
const visibility = (card) => (card.events || []).filter((e) => e.type === "card-visibility-changed").map((e) => e.detail.value);
const sec = (n) => mock.timers.tick(n * 1000);

test("auto_hide: off by default, the card is never hidden", () => {
  const card = mount(lib.DoorbellCard, FRONT);
  assert.equal(card.hidden, undefined);
  assert.deepEqual(visibility(card), []);
  assert.equal(card.getCardSize(), 9);
  assert.equal(card.connectedWhileHidden, false);
});

test("auto_hide: hidden at rest, shown on motion, kept shown for auto_hide_duration after it ends", () => {
  const card = mount(lib.DoorbellCard, { ...FRONT, auto_hide: true });
  assert.equal(card.hidden, true);
  assert.equal(card.style.display, "none");
  assert.equal(card.getCardSize(), 0);
  assert.equal(card.connectedWhileHidden, true, "kept in the page by Home Assistant, to show again");
  assert.deepEqual(visibility(card), [false]);
  card.hass = makeHass({ "binary_sensor.front_door_motion": { state: "on", last_changed: iso() } });
  assert.equal(card.hidden, false);
  assert.equal(card.style.display, "");
  assert.equal(card.getCardSize(), 9);
  // Shown as long as the sensor stays on, whatever the duration.
  sec(600);
  assert.equal(card.hidden, false);
  card.hass = makeHass({ "binary_sensor.front_door_motion": { state: "off", last_changed: iso() } });
  sec(59);
  assert.equal(card.hidden, false, "60 s by default");
  sec(2);
  assert.equal(card.hidden, true);
  assert.deepEqual(visibility(card), [false, true, false]);
});

test("auto_hide: a new event during the cooldown starts it again", () => {
  const card = mount(lib.DoorbellCard, { ...FRONT, auto_hide: true, auto_hide_duration: 30 });
  card.hass = makeHass({ "binary_sensor.front_door_person": { state: "on", last_changed: iso() } });
  card.hass = makeHass();
  sec(20);
  card.hass = makeHass({ "binary_sensor.front_door_motion": { state: "on", last_changed: iso() } });
  card.hass = makeHass();
  sec(20);
  assert.equal(card.hidden, false, "30 s from the end of the second event");
  sec(11);
  assert.equal(card.hidden, true);
});

test("auto_hide: a ring the card saw shows it for ring_duration, then auto_hide_duration", () => {
  const card = mount(lib.DoorbellCard, { ...FRONT, auto_hide: true, auto_hide_duration: "90s" });
  // Reolink's visitor sensor is on for a few seconds only.
  card.hass = makeHass({ "binary_sensor.front_door_visitor": { state: "on", last_changed: iso() } });
  sec(2);
  card.hass = makeHass({ "binary_sensor.front_door_visitor": { state: "off", last_changed: iso() } });
  sec(30 + 85);
  assert.equal(card.hidden, false);
  sec(10);
  assert.equal(card.hidden, true);
});

test("auto_hide: an event entity's event shows it for ring_duration, then auto_hide_duration", () => {
  const card = mount(lib.DoorbellCard, { ...GATE, auto_hide: true, auto_hide_duration: "2m" });
  assert.equal(card.hidden, true, "events of 12 and 49 minutes ago are over");
  card.hass = makeHass({ "event.gate_motion": { state: iso(), last_changed: iso() } });
  assert.equal(card.hidden, false);
  sec(30 + 115);
  assert.equal(card.hidden, false);
  sec(10);
  assert.equal(card.hidden, true);
});

test("auto_hide_duration: seconds, or a text in seconds or minutes", () => {
  const seconds = (auto_hide_duration) => mount(lib.DoorbellCard, { ...FRONT, auto_hide: true, auto_hide_duration })._autoHideSeconds();
  assert.equal(seconds(undefined), 60);
  assert.equal(seconds(45), 45);
  assert.equal(seconds("45"), 45);
  assert.equal(seconds("90s"), 90);
  assert.equal(seconds("2m"), 120);
  assert.equal(seconds("1.5 M"), 90);
  assert.equal(seconds(0), 0);
  assert.equal(seconds(99999), 3600);
  assert.equal(seconds("soon"), 60);
});

test("auto_hide_cooldown / cooldown (#38): the names of the issue, aliases of auto_hide_duration", () => {
  const seconds = (cfg) => mount(lib.DoorbellCard, { ...FRONT, auto_hide: true, ...cfg })._autoHideSeconds();
  assert.equal(seconds({ auto_hide_cooldown: "2m" }), 120);
  assert.equal(seconds({ auto_hide_cooldown: 30 }), 30);
  assert.equal(seconds({ cooldown: "90s" }), 90);
  assert.equal(seconds({ auto_hide_duration: "45s", auto_hide_cooldown: "2m" }), 45, "auto_hide_duration wins");
});

test("auto_hide: shown while the dashboard is edited, in the editor's preview and in the card picker", () => {
  const card = mount(lib.DoorbellCard, { ...FRONT, auto_hide: true });
  assert.equal(card.hidden, true);
  card.editMode = true;
  assert.equal(card.hidden, false);
  card.editMode = false;
  assert.equal(card.hidden, true);
  card.preview = true;
  assert.equal(card.hidden, false);
  card.hass = makeHass();
  assert.equal(card.hidden, false);
  const picked = new lib.DoorbellMiniCard();
  picked.style = {};
  picked.getRootNode = () => ({ host: { localName: "hui-card-picker" } });
  picked.setConfig({ type: "custom:x", ...FRONT, auto_hide: true });
  picked.hass = makeHass();
  assert.notEqual(picked.hidden, true);
});

test("auto_hide: it waits for the live view opened by a tap; hidden, the popup closes and the mini card folds back", async () => {
  const card = mount(lib.DoorbellCard, { ...FRONT, auto_hide: true, auto_hide_duration: 10 });
  lib.window.customElements.define("ha-camera-stream", class { addEventListener() {} remove() {} });
  card.hass = makeHass({ "binary_sensor.front_door_motion": { state: "on", last_changed: iso() } });
  card._openPopup({ kind: "messages" });
  card._liveFor = "camera.front_door_fluent";
  assert.match(card.shadowRoot.innerHTML, /class="modal"/);
  card.hass = makeHass();
  sec(11);
  assert.notEqual(card.hidden, true, "watched");
  card._liveFor = null;
  card.hass = makeHass();
  assert.equal(card.hidden, true);
  assert.equal(card._popup, null);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /class="modal"/);
  const mini = mount(lib.DoorbellMiniCard, { ...FRONT, auto_hide: true, auto_hide_duration: 10 }, makeHass({ "binary_sensor.front_door_motion": { state: "on", last_changed: iso() } }));
  mini._setZoom(true);
  assert.equal(mini.getCardSize(), 9);
  mini.hass = makeHass();
  sec(11);
  assert.equal(mini._zoomed, false);
  assert.equal(mini.getCardSize(), 0);
});

test("visual editor: auto_hide toggle, its duration once on, a duration with its unit kept", () => {
  const ed = new lib.DoorbellCardEditor();
  ed.setConfig({ type: "custom:doorbell-card" });
  ed.hass = makeHass();
  const form = ed.children[0];
  assert.ok(JSON.stringify(form.schema).includes('"auto_hide"'));
  assert.ok(!JSON.stringify(form.schema).includes('"auto_hide_duration"'));
  assert.equal(form.computeLabel({ name: "auto_hide" }), "Hide at rest (shown on a ring, motion or person)");
  ed.setConfig({ type: "custom:doorbell-card", auto_hide: true, auto_hide_duration: "2m" });
  assert.ok(JSON.stringify(form.schema).includes('"auto_hide_duration"'));
  assert.equal(form.data.auto_hide_duration, 120);
  const events = [];
  ed.dispatchEvent = (ev) => events.push(ev);
  const change = (value) => form.listeners["value-changed"]({ stopPropagation() {}, detail: { value: { type: "custom:doorbell-card", ...value } } });
  change({ auto_hide: true, auto_hide_duration: 120, title: "Door" });
  assert.deepEqual(clone(events[0].detail.config), { type: "custom:doorbell-card", auto_hide: true, auto_hide_duration: "2m", title: "Door" });
  change({ auto_hide: false, auto_hide_duration: 60 });
  assert.deepEqual(clone(events[1].detail.config), { type: "custom:doorbell-card" });
  const mini = new lib.DoorbellMiniCardEditor();
  mini.setConfig({});
  mini.hass = makeHass();
  assert.ok(JSON.stringify(mini.children[0].schema).includes('"auto_hide"'));
});
