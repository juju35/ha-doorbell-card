# Changelog

## 1.11.0 - 2027-01-02

### Features
- **`live_ask_again`**: the page hidden (phone locked, another app) closes the live view, which waits for a new press when the page comes back. Scrolling changes nothing (juju35/ha-camera#203).

## 1.10.0 - 2027-01-02

### Features
- **Live view on permission**: `live_permission` names the entity that allows the live view. While it is `on`, a tap on the snapshot starts it; off, missing, unknown or unavailable, no stream is asked. The permission lost while it plays goes back to the snapshot. On both cards, in the visual editor too (juju35/ha-camera#200).

## 1.9.0 - 2027-01-01

### Features
- **`animations: false`**: stops everything that moves in one card, its animations and its transitions, and keeps its states and its buttons. In YAML and in the visual editor, for the full card and the mini card. Nothing changes without it, and the reduced motion setting of the system still stops them everywhere.

## 1.8.1 - 2027-01-01

### Fixes
- **Header icon**: at rest, the doorbell now shows a Material Design icon, as on the other cards.

### Performance
- The JavaScript files of the release are minified: they are about a quarter smaller, so dashboards download and read them faster. Nothing else changes.

## 1.8.0 - 2026-12-30

### Features
- **Tapo recordings start sooner** (as on ha-camera): with [ha-tapo](https://github.com/juju35/ha-tapo) 1.8.0 or newer, a recording plays while it is copied from the camera, on the timeline and with **Watch**, next to a ring. A moment not copied yet plays as soon as the copy reaches it. Where that is not possible, it plays once it is whole, as before.

### Fixes
- **Reolink recordings**: one that Home Assistant's player can't play now says so, instead of loading for ever.
- **Recordings, the page no longer goes up** when another day or another camera is chosen.
- **Recordings, a moment past what is copied**: chosen while the recording is still on its way, or with the arrow keys, it plays there, not earlier.
- **Recordings, back on the page** after it was hidden: the video goes on where it was, and stays paused if it was.
- **Recordings, an address that no longer plays** is asked for again at the next try.

### Performance
- **Recordings**: choosing one, or a new one that comes, no longer draws the whole list again: the pictures, the focus and the scroll stay. Nothing is written to the page while nothing changes.
- **Tapo recordings**: `thumbnails: true` no longer has each recording on screen copied whole from the camera.

## 1.7.0 - 2026-12-30

### Features
- **Reolink recordings**, found by themselves (SD card, Home Hub, NVR): a filter by what was detected, a mark on each recording, an SD / HD switch and how full the storage is.
- **Watch**, next to a ring, plays Reolink's recordings too.
- **Recordings**: previous and next buttons, a recording that follows within 5 seconds plays by itself, the hour under the pointer on the 24 hours, and the keyboard (Space, arrows, M, F).
- Contributed by @damien51 (juju35/ha-camera#181, juju35/ha-camera#183): thank you!

## 1.6.1 - 2026-12-29

### Fixes
- **Reolink** in any language: the HD and SD streams and the two lenses are told by their translation keys, no longer by the English words of their entity ids.
- A camera whose entity id has *ext* in it (*extérieur*) is no longer taken for Reolink's balanced stream: it keeps its HD / SD switch.

## 1.6.0 - 2026-12-27

### Features
- **Doorbells with a second lens** (juju35/ha-camera#174): one lens large, the other a small still picture over it (one stream only), on the card and in fullscreen. A tap on it swaps the lenses, its − button folds it. Found by itself: UniFi Protect's package camera, the dual lens cameras of Tapo Cameras and Reolink. `second_lens` sets it for other cameras, or `false` leaves it out.

### Fixes
- **Hold to talk** and **Hold to open** no longer end when another finger is let go.
- Near the end of a page, leaving fullscreen no longer scrolls the page up: a camera and the recordings.

## 1.5.2 - 2026-12-27

### Fixes
- With the classic header (`illustration: false`), a page scrolled to its end no longer moves up when the card is drawn again.
- When a value changes, the card is updated in place instead of being written again: hover, focus, scroll and animations are kept.

## 1.5.1 - 2026-12-26

### Fixes
- **Live** is said once the stream plays: *Connecting…* before its first frame, and whenever it drops (juju35/ha-camera#127).

## 1.5.0 - 2026-12-26

### Features

The camera now behaves as on ha-camera, ha-baby-monitor-card and ha-security-panel:

- **Fullscreen**: a tap on the live view opens it, another one leaves it; its cross closes the live view, which a tap did before. **Hold to talk** and **Hold to open** become an intercom's large round buttons, under the picture or beside it. The screen stays awake.
- **Zoom** (a double tap, two fingers, a trackpad pinch, the wheel in fullscreen), a **sound** button, also with `camera_view: live`, and **picture in picture**, which goes on out of the card's sight.
- **HD | SD** under the title when the doorbell has both: two camera entities (Reolink clear and fluent, UniFi Protect's resolutions), the camera's own `select`, or a Frigate sub-stream. HD in fullscreen, unless `fullscreen_quality` says otherwise.
- The buttons over the live view **fade out** after 5 seconds (`overlay_timeout`, `0` for never), but the two you hold. `hide_overlay` leaves some of them out.
- **Frigate**: its sub-stream in SD, `frigate: { player, sd_stream, instance }`, and the doorbell's own camera (`controls_from`, found by itself), which completes the card and plays while Frigate is unavailable, with *Frigate unavailable* on the picture.
- **Recordings** on a timeline (`recordings`, found by themselves with Tapo Cameras), and **Watch** next to each ring that was filmed: its recording plays in the camera's place. `recordings_admin_only` keeps them for the administrators.
- With `camera_view: live`, a tap on the camera opens fullscreen instead of its dialog, which has its own button.

### Fixes

- **The live stream no longer starts again** each time the card changes. It did on a motion, a ring, and every minute with *5 minutes ago*: eight connections in five minutes. The card is now drawn again around its video.
- **One session per camera**, as on ha-camera: the live view plays WebRTC alone, or HLS alone when WebRTC brings no picture, and tries WebRTC again behind it later. Home Assistant's player opened both side by side, which a doorbell that allows few connections does not stand. **Hold to talk** works as before, and shows only while the player can take the microphone.
- `auto_hide` no longer hides the card while you watch the live view you opened, or talk to the visitor: it waits until you are done.
- A quick scroll away and back keeps the live view: it stops after 3 seconds out of sight.
- `camera_view: live` plays even when no other card of the page has loaded Home Assistant's player.
- A slow camera is asked for one snapshot at a time, instead of a new one every `refresh_interval` seconds that dropped the one on its way.

## 1.4.1 - 2026-12-26

### Fixes
- The dashboard no longer jumps back up when the card is drawn again.
- The keyboard focus stays on its button when the card is drawn again.

## 1.4.0 - 2026-12-24

### Features

- The header puts the doorbell first: nearly the height of the banner, in front of a quiet house. It was a small one next to
  the front door.
- While it rings, sound waves leave the doorbell in an orange light; a motion or a person shows the visitor in the field of
  the camera, framed once a person is recognised.

### Fixes

- The picture fades where the text begins, so that a long title or status stays readable over it.

## 1.3.1 - 2026-12-16

### Fixes
- Accept `auto_hide_cooldown` and `cooldown` as aliases for `auto_hide_duration`. The duration setting still takes precedence, followed by `auto_hide_cooldown` (#40).

## 1.3.0 - 2026-12-15

### Features
- `auto_hide`: the card is hidden at rest and shows itself on a ring, a motion or a person, then stays for `auto_hide_duration` (60 s by default; seconds, `"90s"` or `"2m"`) after the last one ended, started again by a new one. No gap is left in a sections view; the card stays shown while the dashboard is edited, in the editor's preview and in the card picker; hidden, it loads no snapshot, its live stream stops and an open popup closes. Both options are in the visual editor (#38).

## 1.2.0 - 2026-12-12

### Features
- Live view on a tap of the snapshot, with Hold to talk (Home Assistant's two-way audio, when the camera supports it) and Hold to open (held a second, no confirmation); `live_on_tap: false` keeps the camera's dialog (#35).

## 1.1.8 - 2026-12-12

### Fixes
- Translations: a card built while its language was still loading — not yet in the page (masonry view, a view kept in cache, a cold start of the iOS app) — is now redrawn in its language once the file is in, instead of staying in English. A language file that fails to load is fetched again after 1, 2, 4, 8 then 16 s, and the language picked in Home Assistant is fetched at once along with the page's.
- Buttons follow the charter of the ha-* cards: an outline on a see-through face instead of smoked glass, the main action (Open) and an action that is on with an accent outline and the icon in the accent color, the quick messages with the 18 px radius of the text buttons.
- Visual editor: the option labels are translated again once the language's file is in.

## 1.1.7 - 2026-12-10

### Fixes
- Status pill: placed again whenever the card's width changes, even by a fraction of a pixel. The width was rounded, so a card crossing a CSS breakpoint by a quarter of a pixel kept the old placement, the title cut beside the pill.

## 1.1.6 - 2026-11-27

### Fixes
- Idle states use the theme's secondary text colour (`--secondary-text-color`), like every ha-* card.

## 1.1.5 - 2026-11-24

### Maintenance
- The card source is split into ES modules: `src/strings/` (entry `src/strings/index.js`), `src/doorbell-card/` (entry `src/doorbell-card/index.js`), cut at its sections, with the translations in one file per language (`i18n/<lang>.js`). `scripts/bundle.mjs` concatenates them back, in their original order, into the same single file and per-language files as before; the tests evaluate that bundle.

## 1.1.4 - 2026-11-22

### Performance
- Card picker: the previews are back (`preview: true`), and light. Each card's preview is drawn only once it scrolls into view of Home Assistant's card picker, which otherwise builds the preview of every card at once: until then it holds Home Assistant's state (no render, no history request, no animation). On a dashboard or in the card editor the card is drawn as before.

## 1.1.3 - 2026-11-22

### Performance
- Card picker: the cards no longer ask Home Assistant for a live preview (`preview: false` in `window.customCards`). The picker drew every card at once (history requests, animations), which made the list slow to open; it now shows each card's description instead.

## 1.1.2 - 2026-11-20

### Fixes
- Discovery: a doorbell recognised by its device class is found once its entity gets a state, even when the registries reached the card first (it stayed missing until the registries changed).
- The ring snapshots kept in memory are freed when the card gets a new configuration.
- A pending status-pill fit is cancelled when the card leaves the page.
- Quick messages without `tts_engine` use Home Assistant Cloud's engine when it is set up, else the first available `tts` entity by ID, instead of whichever `tts` entity came first in the states (an unavailable engine is skipped).

## 1.1.1 - 2026-11-18

### Fixes
- Illustrated header: `auto` now follows the Home Assistant theme alone — a light theme keeps the day picture after sunset, a dark theme still shows the night one.

## 1.1.0 - 2026-11-17

### Features
- Illustrated header on both cards (90 px): the front of the house (siding wall, roof edge, porch lantern, front door, house number, potted plant) on a 10 px concrete strip, with the card's own doorbell drawn big beside the door, in its finish and animated by its state (vibrating with sound waves while it rings, radar on motion, detection frame on a person); the porch lantern blinks while it rings. The title, the status chip and the subtitle sit on the wall at the left.
- Night picture (dark wall, lit lantern and door glass) while the sun is below the horizon, else with the dark theme; `illustration_theme: day | night` forces it, `illustration: false` keeps the classic header. Both options are in the visual editors, in every language.
- The header icon's color always follows the state: gray when idle, the accent while ringing, blue on a detection, amber when the door is unlocked, red when offline.
- Status pill on the title line, right after the title, in the header icon's color (gray when idle), only when the whole title and its whole label fit there; otherwise on its own line under the subtitle (then kept to one line), and only its dot when even that does not fit in the banner or the card is 200 px wide or less (measured on the rendered card, so that it fits in every language). The mini card's detail button is a 24 px round glass button in the top right corner of the header.
- Night picture with the dark theme even while the sun is up
- Full card: while idle, the big line under the header shows the last visitor's time (under a small "Last visitor" caption) instead of repeating the "Idle" already in the status pill; ringing, a detection, an unlocked door or offline stay big.

## 1.0.2 - 2026-11-14

### Fixes
- Visual editors: `mute_inverted` was YAML only; both editors now offer it under the mute switch, as Automatic (from the switch's name), on while it rings aloud, or on while muted, in every language.
- Mini card visual editor: it now offers the full card's options that its detailed view uses (`show_subtitle`, `show_last`, `show_details`, `show_history`, `camera_view`, `collapsed`, `history_count`, `history_hours`), which could only be set in YAML.

## 1.0.1 - 2026-11-13

### Fixes
- Folding back on a tap elsewhere now works on iOS (Safari and the companion app): a tap on something that is not clickable sent no click to the page, so the unfolded sections, the popup and the detailed view of the mini card stayed open. The press and the release are caught instead; a slider dragged out of the card and a scroll do not fold anything.
- Leaving the card (another dashboard view, a conditional card hidden) brings it back in its default state: sections folded as configured, popup closed, mini card compact.
- Clicks lost under an update: Home Assistant updates the card several times a second, and an update that rewrote the card between the press and the release replaced the element pressed, so that the click landed on the card itself and did nothing. The card is no longer rewritten while a press is in progress; the pending update is drawn right after the click.
- Focus ring after a mouse click: the focus was put back on the clicked element after each update, which drew the focus ring. It is now kept across updates only for the keyboard.

## 1.0.0 - 2026-11-13

### Features
- **Doorbell Card** (`custom:doorbell-card`) for video doorbells and intercoms: drawn doorbell colored by its state, camera preview (refreshed snapshot or live stream), last visitor (time, day, how long ago, snapshot), quick actions (open the door or the gate after a confirmation at the top of the card, quick messages by text-to-speech or on the doorbell's display, mute the chime), details (rings today, last motion, lock, battery) and ring history from the recorder.
- **Doorbell Mini Card** (`custom:doorbell-mini-card`): state, last visitor, Open and Mute buttons, and a detail button switching to the full card.
- Animations of the drawn doorbell: it vibrates with sound waves while it rings, sweeps a radar above its lens on motion and frames a detected person; the camera frame glows and a banner shows while it rings. All of them honour `prefers-reduced-motion`.
- Entities discovered from the registries for Ring, Reolink, UniFi Protect, Google Nest, Tapo, DoorBird, Aqara (Matter / HomeKit), Frigate and more; every entity can also be set by hand.
- Snapshots taken by the card when a ring arrives, shown as the last visitor's picture and in the history.
- Visual editors for both cards, collapsible sections folded back by a click elsewhere, Sections view sizes and narrow layouts.
- 22 languages: English in the bundle, every other language in its own file loaded on demand.
