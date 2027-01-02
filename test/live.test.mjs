// The live view in Chromium: one session, kept while the card is drawn again around it, and stopped out of sight.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { browser, open, skip } from "./live-page.mjs";

after(() => browser?.close());
const RTC = "ha-web-rtc-player";

test("the live stream goes on while the card is drawn again: a motion, a ring, a minute, a popup", { skip }, async () => {
  const page = await open({ camera_view: "live", hide_overlay: "open" });
  const read = () => page.evaluate(() => [sessions.length, $(".state")?.textContent, $(".line:last-child")?.textContent]);
  assert.deepEqual(await page.evaluate(() => sessions), [RTC], "WebRTC alone, one session");
  const before = await read();
  await page.evaluate(() => {
    window.first = player();
    push({ "binary_sensor.door_motion": st("binary_sensor.door_motion", "on", { device_class: "motion" }) });
  });
  const motion = await page.evaluate(() => $(".det")?.textContent);
  assert.match(motion, /Motion/, "the card did change");
  await page.evaluate(() => push({ "binary_sensor.door_motion": st("binary_sensor.door_motion", "off", { device_class: "motion" }) }));
  await page.evaluate(() => push({ "event.door_ding": st("event.door_ding", new Date().toISOString(), hass.states["event.door_ding"].attributes) }));
  assert.equal(await page.evaluate(() => !!$(".cam.ringing .banner")), true);
  await page.evaluate(() => $('.actions [data-action="open"]').click());
  assert.equal(await page.evaluate(() => !!$(".modal")), true);
  await page.clock.runFor(5 * 60000);
  await page.evaluate(() => $('[data-action="popup_cancel"]').click());
  assert.notDeepEqual(await read(), before);
  assert.deepEqual(await page.evaluate(() => [sessions, player() === first, !!$(".modal"), $(".cam").classList.contains("ringing")]), [[RTC], true, false, false]);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("drawn again around the live stream, the page keeps its scroll position", { skip }, async () => {
  const page = await open({ camera_view: "live" });
  const out = await page.evaluate(() => {
    document.scrollingElement.style.overflowAnchor = "none";
    document.body.insertAdjacentHTML("afterbegin", '<div style="height:2000px"></div>');
    window.scrollTo(0, 1e6);
    const [before, box, el] = [window.scrollY, $("ha-card"), $("ha-card").getRootNode().host];
    const old = $(".state");
    el._html = "";
    el._update();
    return { before, after: window.scrollY, same: $("ha-card") === box, redrawn: !old.isConnected, sessions };
  });
  assert.ok(out.before > 0 && out.redrawn);
  assert.deepEqual([out.after, out.same, out.sessions], [out.before, true, [RTC]]);
  await page.close();
});

test("another camera, or none: the stream follows", { skip }, async () => {
  const page = await open({ camera_view: "live" });
  await page.evaluate(() => push({ "camera.door": st("camera.door", "unavailable") }));
  assert.deepEqual(await page.evaluate(() => [sessions, !!player()]), [[RTC, `-${RTC}`], false]);
  await page.evaluate(() => push({ "camera.other": st("camera.other", "idle", { supported_features: 2 }) }));
  await page.evaluate(() => el.setConfig({ ...el._config, camera: "camera.other" }));
  await page.clock.runFor(50);
  assert.equal(await page.evaluate(() => player()?.entityid), "camera.other");
  await page.close();
});

test("a scroll away and back keeps the stream; gone for longer, it stops, and starts again on the way back", { skip }, async () => {
  const page = await open({ camera_view: "live" });
  const screen = (on) => page.evaluate((on) => el._observer && window.io([{ isIntersecting: on }]), on);
  // The observer's own callback, driven by the test
  await page.evaluate(() => {
    window.IntersectionObserver = class {
      constructor(cb) {
        window.io = cb;
      }
      observe() {}
      disconnect() {}
    };
    el._observer = undefined;
    el.remove();
    sessions.length = 0;
    document.body.append(el);
  });
  await page.clock.runFor(50);
  await screen(false);
  await page.clock.runFor(2000);
  await screen(true);
  await page.clock.runFor(5000);
  assert.deepEqual(await page.evaluate(() => sessions), [RTC]);
  await screen(false);
  await page.clock.runFor(3100);
  assert.deepEqual(await page.evaluate(() => sessions), [RTC, `-${RTC}`]);
  await screen(true);
  await page.clock.runFor(50);
  assert.deepEqual(await page.evaluate(() => sessions), [RTC, `-${RTC}`, RTC]);
  await page.evaluate(() => el.remove());
  await page.clock.runFor(5000);
  assert.deepEqual(await page.evaluate(() => sessions), [RTC, `-${RTC}`, RTC, `-${RTC}`]);
  await page.close();
});

test("WebRTC without a picture: HLS alone, without the talk button; WebRTC comes back with it, unless heard", { skip }, async () => {
  for (const heard of [false, true]) {
    const page = await open(heard ? {} : { camera_view: "live" });
    if (heard) await page.evaluate(() => $('[data-action="live"]').click());
    await page.clock.runFor(100);
    const talk = () => page.evaluate(() => [player()?.localName, !!$('[data-action="talk"]')]);
    const streams = (hasVideo) =>
      page.evaluate((hasVideo) => $(".stream db-camera-stream").lastElementChild.dispatchEvent(new CustomEvent("streams", { bubbles: true, composed: true, detail: { hasVideo } })), hasVideo);
    assert.deepEqual(await talk(), [RTC, true]);
    await streams(false);
    await page.clock.runFor(100);
    assert.deepEqual(await talk(), ["ha-hls-player", false]);
    await page.clock.runFor(61000);
    // Heard: the player is not changed under the visitor's voice
    assert.equal(await page.evaluate(() => $(".stream db-camera-stream").childElementCount), heard ? 1 : 2);
    if (!heard) {
      await streams(true);
      await page.clock.runFor(100);
      assert.deepEqual(await talk(), [RTC, true]);
    }
    await page.close();
  }
});

test("hold to talk: the microphone of the player on screen, off on release and when the live view closes", { skip }, async () => {
  const page = await open();
  await page.evaluate(() => $('[data-action="live"]').click());
  await page.clock.runFor(100);
  const down = () => page.evaluate(() => $('[data-action="talk"]').dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true, button: 0 })));
  await down();
  await page.clock.runFor(50);
  assert.deepEqual(await page.evaluate(() => [talks, $('[data-action="talk"]').getAttribute("aria-pressed")]), [["on"], "true"]);
  await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerup")));
  await page.clock.runFor(50);
  assert.deepEqual(await page.evaluate(() => [talks, player().microphoneState]), [["on", "off"], "off"]);
  await down();
  await page.evaluate(() => el.remove());
  assert.deepEqual(await page.evaluate(() => talks), ["on", "off", "on", "off"]);
  await page.close();
});

test("a slow camera is asked for one picture at a time", { skip }, async () => {
  const page = await open({ refresh_interval: 1 });
  await page.evaluate(() => {
    window.asked = [];
    window.Image = class {
      set src(v) {
        asked.push(v);
      }
      decode() {
        return new Promise((ok) => (window.arrive = ok));
      }
    };
    const s = hass.states["camera.door"];
    push({ "camera.door": { ...s, attributes: { ...s.attributes, entity_picture: "/api/door.jpg" } } });
  });
  await page.clock.runFor(5000);
  assert.equal(await page.evaluate(() => asked.length), 1);
  await page.evaluate(() => arrive());
  await page.clock.runFor(1100);
  assert.deepEqual(await page.evaluate(() => [asked.length, $("img[data-cam]").getAttribute("src") === asked[0]]), [2, true]);
  // Never answered: given up after 30 s
  await page.clock.runFor(32000);
  assert.equal(await page.evaluate(() => asked.length), 3);
  await page.close();
});

test("camera_view: live loads Home Assistant's player when no other card has", { skip }, async () => {
  const page = await open({ camera_view: "live" }, { late: true });
  assert.deepEqual(await page.evaluate(() => [!!player(), !!$("img[data-cam]")]), [false, true]);
  await page.evaluate(() => lateStream());
  await page.clock.runFor(50);
  assert.equal(await page.evaluate(() => player()?.localName), RTC);
  await page.close();
});

test("live_permission (ha-camera#200): no stream before a tap, none without the permission, a new tap once it is back", { skip }, async () => {
  for (const camera_view of ["live", "snapshot"]) {
    const page = await open({ camera_view, live_permission: "binary_sensor.live" });
    const set = async (state) => {
      await page.evaluate((state) => push({ "binary_sensor.live": state ? st("binary_sensor.live", state) : undefined }), state);
      await page.clock.runFor(50);
    };
    const tap = async () => {
      await page.evaluate(() => $(".cam").dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, detail: 1 })));
      await page.clock.runFor(400);
    };
    const seen = () => page.evaluate(() => [!!player(), $(".cam .fdown")?.textContent ?? null, !!$(".cam .play")]);
    const deny = [false, "Live view not allowed", false];
    await page.evaluate(() => {
      window.infos = 0;
      el.addEventListener("hass-more-info", () => window.infos++);
    });
    for (const state of [null, "off", "unknown", "unavailable"]) {
      await set(state);
      await tap();
      assert.deepEqual(await seen(), deny, `${camera_view} ${state}`);
    }
    assert.deepEqual(await page.evaluate(() => [sessions, infos]), [[], 0], "no session, nor Home Assistant's dialog of the camera");
    await set("on");
    assert.deepEqual(await seen(), [false, null, true]);
    await tap();
    assert.deepEqual(await seen(), [true, null, false]);
    await set("off");
    assert.deepEqual(await seen(), deny);
    await set("on");
    assert.deepEqual(await seen(), [false, null, true]);
    assert.deepEqual(await page.evaluate(() => sessions), [RTC, `-${RTC}`]);
    assert.deepEqual(page.errors, []);
    await page.close();
  }
});

test("live_permission: taken back while Home Assistant's player loads, nothing starts", { skip }, async () => {
  const page = await open({ live_permission: "binary_sensor.live" }, { late: true });
  await page.evaluate(() => push({ "binary_sensor.live": st("binary_sensor.live", "on") }));
  await page.evaluate(() => $(".cam").dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, detail: 1 })));
  await page.evaluate(() => push({ "binary_sensor.live": st("binary_sensor.live", "off") }));
  await page.evaluate(() => lateStream());
  await page.evaluate(() => push({ "binary_sensor.live": st("binary_sensor.live", "on") }));
  await page.clock.runFor(3000);
  assert.deepEqual(await page.evaluate(() => [sessions, !!player()]), [[], false]);
  await page.close();
});

test("live_ask_again (ha-camera#203): the page hidden closes the live view, which waits for a tap, always live or not", { skip }, async () => {
  for (const camera_view of ["live", "snapshot"]) {
    const page = await open({ camera_view, live_ask_again: true });
    const show = async (state) => {
      await page.evaluate((state) => {
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
        document.dispatchEvent(new Event("visibilitychange"));
      }, state);
      await page.clock.runFor(400);
    };
    const tap = async () => {
      await page.evaluate(() => $(".cam").dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, detail: 1 })));
      await page.clock.runFor(400);
    };
    const seen = () => page.evaluate(() => [!!player(), !!$(".cam .play")]);
    if (camera_view === "snapshot") await tap();
    assert.deepEqual(await seen(), [true, false], camera_view);
    await show("hidden");
    await show("visible");
    assert.deepEqual(await seen(), [false, true], camera_view);
    await tap();
    assert.deepEqual(await seen(), [true, false], camera_view);
    assert.deepEqual(page.errors, []);
    await page.close();
  }
});

test("live_ask_again: the page hidden while Home Assistant's player loads, nothing starts", { skip }, async () => {
  const page = await open({ live_ask_again: true }, { late: true });
  await page.evaluate(() => $(".cam").dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, detail: 1 })));
  await page.evaluate(() => {
    for (const state of ["hidden", "visible"]) {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
      document.dispatchEvent(new Event("visibilitychange"));
    }
    lateStream();
  });
  await page.clock.runFor(3000);
  assert.deepEqual(await page.evaluate(() => [sessions, !!player()]), [[], false]);
  await page.close();
});
