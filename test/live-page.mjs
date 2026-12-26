// A page with the card, the live camera and stand-ins for Home Assistant's players that count their sessions, for the
// tests in Chromium (Playwright's, or CHROMIUM_PATH; null without it: the tests are skipped).
import { doorbellCardSource, stringsSource } from "./source.mjs";

const { chromium } = await import("playwright").catch(() => ({}));
export const browser = await chromium?.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}).catch((err) => {
  if (process.env.CI) throw err;
  return null;
});
export const skip = !browser && "no Chromium";

export const open = async (config = {}, { width = 420, tag = "doorbell-card", late = false } = {}) => {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.errors = [];
  page.on("pageerror", (err) => page.errors.push(err.message));
  // A secure page of its own: storage, and the microphone's rule
  await page.route("https://ha.test/**", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><body style='margin:0;font-family:Roboto,Arial,sans-serif'></body>" }));
  await page.clock.install({ time: new Date("2026-11-13T10:47:00Z") });
  await page.goto("https://ha.test/");
  await page.evaluate((late) => {
    window.sessions = [];
    window.talks = [];
    window.calls = [];
    const player = (tag, more = (c) => c) =>
      customElements.define(
        tag,
        more(
          class extends HTMLElement {
            connectedCallback() {
              if (!this.firstChild) this.append(document.createElement("video"));
              window.sessions.push(tag);
            }
            disconnectedCallback() {
              window.sessions.push(`-${tag}`);
            }
          },
        ),
      );
    window.lateStream = () => player("ha-camera-stream");
    if (!late) lateStream();
    player("ha-hls-player");
    player("ha-web-rtc-player", (Base) =>
      class extends Base {
        microphoneState = "off";
        async toggleMicrophone() {
          this.microphoneState = this.microphoneState === "on" ? "off" : "on";
          window.talks.push(this.microphoneState);
          this.dispatchEvent(new CustomEvent("microphone-changed", { bubbles: true, composed: true }));
        }
      });
    customElements.define(
      "ha-card",
      class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: "open" }).innerHTML = "<style>:host{display:block;background:var(--card-background-color);color:var(--primary-text-color);border-radius:12px}</style><slot></slot>";
        }
      },
    );
  }, late);
  await page.addScriptTag({ content: `${stringsSource}\n${doorbellCardSource}` });
  await page.evaluate(
    ({ config, tag }) => {
      const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
      window.st = (id, state, attributes = {}, min = 0) => ({ entity_id: id, state, attributes, last_changed: ago(min), last_updated: ago(min) });
      const ent = (id, device_id, platform = "reolink") => ({ entity_id: id, device_id, platform });
      const cam = (name) => ({ supported_features: 2, entity_picture: `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='9'><title>${name}</title></svg>`, friendly_name: name });
      const list = [
        st("camera.door", "idle", cam("Door")),
        st("event.door_ding", ago(5), { device_class: "doorbell", event_type: "ring", event_types: ["ring"] }, 5),
        st("binary_sensor.door_motion", "off", { device_class: "motion" }, 9),
        st("lock.door", "locked", { supported_features: 1 }, 60),
      ];
      window.hass = {
        states: Object.fromEntries(list.map((s) => [s.entity_id, s])),
        entities: Object.fromEntries(list.map((s) => [s.entity_id, ent(s.entity_id, "d")])),
        devices: { d: { id: "d", name: "Door", area_id: "porch" } },
        language: "en",
        locale: { language: "en" },
        themes: {},
        user: { is_admin: true },
        ws: { "camera/capabilities": () => ({ frontend_stream_types: ["hls", "web_rtc"], two_way_audio: true }), "auth/sign_path": (m) => ({ path: m.path }) },
        callWS: async (m) => hass.ws[m.type]?.(m) ?? {},
        callService: async (...a) => void window.calls.push(a),
      };
      window.push = (states = {}, more = {}) => {
        window.hass = { ...hass, ...more, states: { ...hass.states, ...states } };
        el.hass = hass;
      };
      window.el = document.createElement(tag);
      el.setConfig({ type: `custom:${tag}`, device: "d", ...config });
      document.body.append(el);
      window.$ = (s) => el.shadowRoot.querySelector(s);
      window.player = () => $(".stream db-camera-stream")?.firstElementChild;
      push();
    },
    { config, tag },
  );
  await page.clock.runFor(50);
  return page;
};
