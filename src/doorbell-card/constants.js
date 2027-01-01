// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// Brand of the device, from the integration (platform) that provides it.
export const PLATFORMS = {
  ring: "Ring",
  reolink: "Reolink",
  unifiprotect: "UniFi Protect",
  nest: "Google Nest",
  tapo_control: "Tapo",
  tapo: "Tapo",
  doorbird: "DoorBird",
  matter: "Matter",
  homekit_controller: "HomeKit",
  frigate: "Frigate",
  eufy_security: "eufy",
  blink: "Blink",
  amcrest: "Amcrest",
  hikvision: "Hikvision",
  onvif: "ONVIF",
  aqara: "Aqara",
};

// Entity roles, recognized from the translation key or the entity id (the object id, without its domain).
export const DOORBELL_RE = /(^|_)(ding|doorbell|visitor|ring|rings|chime|pressed|button_pressed|press|call)(_|$)/;
export const MOTION_RE = /(^|_)motion(_|$)/;
export const PERSON_RE = /(^|_)(person|people|human|face|occupancy)(_|$)/;
export const PERSON_FIRST_RE = /(^|_)(person|people|human)(_|$)/;
// Detections of their own, which some integrations (Reolink) give the motion device class too.
export const DETECTION_RE = /(^|_)(person|people|human|face|occupancy|vehicle|pet|animal|package|cry|tamper|visitor|ding|doorbell)(_|$)/;
export const OPENER_RE = /(^|_)(open|opener|unlock|relay|relay_\d+|gate|strike|door|buzzer|intercom)(_|$)/;
export const MUTE_RE = /(^|_)(mute|muted|do_not_disturb|dnd|silent|silence|button_sound|chime|chime_sound|ringtone|doorbell_sound)(_|$)/;
// A switch named after the sound itself (chime, button sound) is on while the doorbell rings aloud: muted when off.
export const SOUND_RE = /(^|_)(button_sound|chime|chime_sound|ringtone|doorbell_sound)(_|$)/;
export const MESSAGE_RE = /(^|_)(message|lcd|lcd_message|doorbell_text|text)(_|$)/;
// Camera entities that are a second view of the same camera (Reolink "clear" main stream, snapshot archives).
export const SECONDARY_CAMERA_RE = /(_clear|_snapshots?|_package(_camera)?|_telephoto(_\w+)?|_autotrack(_\w+)?|_ext)$|_lens_[1-9]/;
// The same by translation key, whatever the language of the entity ids (Reolink: main, ext, snapshots_sub, main_lens_1).
export const SECONDARY_CAMERA_KEY_RE = /^(main|ext)(_|$)|snapshots|^(telephoto|autotrack)_|_lens_[1-9]/;

export const DEFAULT_COLLAPSED = ["details"];
export const DEFAULT_RING_SECONDS = 30;
// auto_hide (#38): the card stays shown this long after the last ring, motion or person.
export const DEFAULT_AUTO_HIDE_SECONDS = 60;
export const DEFAULT_HISTORY_HOURS = 24;
export const DEFAULT_HISTORY_COUNT = 5;
export const DEFAULT_REFRESH = 10;
export const HISTORY_REFETCH_MS = 10 * 60 * 1000;
// Snapshots taken by the card when a ring arrives, kept for the history while the page is open.
export const MAX_CAPTURES = 10;
// Switches and openers only change on the next poll of some integrations: the requested state is shown meanwhile.
export const PENDING_MS = 20000;
export const CONFIRM_GUARD_MS = 400;
// Time the Open button shows the request in progress (and ignores another press).
export const OPENING_MS = 4000;
// The live view opened by a tap on the snapshot (#35) goes back to the snapshot after this long.
export const LIVE_MAX_MS = 5 * 60 * 1000;
// Seconds without a touch, a mouse move or a key before the buttons over the live picture fade out.
export const DEFAULT_OVERLAY_SECONDS = 5;
// The live view stops this long after the card left the screen: a scroll back does not start it again.
export const LIVE_LEAVE_MS = 3000;
// The second lens' still picture is taken again this often.
export const SECOND_LENS_MS = 10000;
// A picture that takes longer than this is given up, and the next one asked for.
export const PICTURE_MAX_MS = 30000;
// "Hold to open": held this long before the door opens (a ring fills meanwhile), instead of the confirmation.
export const HOLD_OPEN_MS = 1000;
export const OPENER_DOMAINS = ["lock", "button", "switch", "script", "input_button"];

export const ICONS = {
  microphone: "M12,2A3,3 0 0,1 15,5V11A3,3 0 0,1 12,14A3,3 0 0,1 9,11V5A3,3 0 0,1 12,2M19,11C19,14.53 16.39,17.44 13,17.93V21H11V17.93C7.61,17.44 5,14.53 5,11H7A5,5 0 0,0 12,16A5,5 0 0,0 17,11H19Z",
  play: "M8,5.14V19.14L19,12.14L8,5.14Z",
  // mdi:doorbell-video
  doorbell: "M14 15C14 16.11 13.11 17 12 17S10 16.11 10 15 10.9 13 12 13 14 13.9 14 15M18 4V20C18 21.1 17.11 22 16 22H8C6.9 22 6 21.11 6 20V4C6 2.9 6.9 2 8 2H16C17.11 2 18 2.9 18 4M10.5 7C10.5 7.83 11.17 8.5 12 8.5S13.5 7.83 13.5 7 12.83 5.5 12 5.5 10.5 6.17 10.5 7M16 10H8V20H16V10Z",
  bell_ring:
    "M21,19V20H3V19L5,17V11C5,7.9 7.03,5.17 10,4.29C10,4.19 10,4.1 10,4A2,2 0 0,1 12,2A2,2 0 0,1 14,4C14,4.1 14,4.19 14,4.29C16.97,5.17 19,7.9 19,11V17L21,19M14,21A2,2 0 0,1 12,23A2,2 0 0,1 10,21M19.75,3.19L18.33,4.61C20.04,6.3 21,8.6 21,11H23C23,8.07 21.84,5.25 19.75,3.19M1,11H3C3,8.6 3.96,6.3 5.67,4.61L4.25,3.19C2.16,5.25 1,8.07 1,11Z",
  person: "M12,4A4,4 0 0,1 16,8A4,4 0 0,1 12,12A4,4 0 0,1 8,8A4,4 0 0,1 12,4M12,14C16.42,14 20,15.79 20,18V20H4V18C4,15.79 7.58,14 12,14Z",
  motion:
    "M13.5,5.5C14.59,5.5 15.5,4.58 15.5,3.5C15.5,2.38 14.59,1.5 13.5,1.5C12.39,1.5 11.5,2.38 11.5,3.5C11.5,4.58 12.39,5.5 13.5,5.5M9.89,19.38L10.89,15L13,17V23H15V15.5L12.89,13.5L13.5,10.5C14.79,12 16.79,13 19,13V11C17.09,11 15.5,10 14.69,8.58L13.69,7C13.29,6.38 12.69,6 12,6C11.69,6 11.5,6.08 11.19,6.08L6,8.28V13H8V9.58L9.79,8.88L8.19,17L3.29,16L2.89,18L9.89,19.38Z",
  lock: "M12,17A2,2 0 0,0 14,15C14,13.89 13.1,13 12,13A2,2 0 0,0 10,15A2,2 0 0,0 12,17M18,8A2,2 0 0,1 20,10V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V10C4,8.89 4.9,8 6,8H7V6A5,5 0 0,1 12,1A5,5 0 0,1 17,6V8H18M12,3A3,3 0 0,0 9,6V8H15V6A3,3 0 0,0 12,3Z",
  lock_open:
    "M18,1C15.24,1 13,3.24 13,6V8H4C2.9,8 2,8.89 2,10V20C2,21.11 2.9,22 4,22H16C17.11,22 18,21.11 18,20V10C18,8.9 17.11,8 16,8H15V6C15,4.34 16.34,3 18,3C19.66,3 21,4.34 21,6V8H23V6C23,3.24 20.76,1 18,1M10,13C11.1,13 12,13.89 12,15C12,16.11 11.11,17 10,17C8.9,17 8,16.11 8,15C8,13.9 8.9,13 10,13Z",
  door_open: "M12,3C10.89,3 10,3.89 10,5H3V19H2V21H22V19H21V5C21,3.89 20.11,3 19,3H12M12,5H19V19H12V5M5,11H7V13H5V11Z",
  message: "M20,2H4A2,2 0 0,0 2,4V22L6,18H20A2,2 0 0,0 22,16V4C22,2.89 21.1,2 20,2M6,9H18V11H6M14,14H6V12H14M18,8H6V6H18",
  volume_off:
    "M12,4L9.91,6.09L12,8.18M4.27,3L3,4.27L7.73,9H3V15H7L12,20V13.27L16.25,17.53C15.58,18.04 14.83,18.46 14,18.7V20.77C15.38,20.45 16.63,19.82 17.68,18.96L19.73,21L21,19.73L12,10.73M19,12C19,12.94 18.8,13.82 18.46,14.64L19.97,16.15C20.62,14.91 21,13.5 21,12C21,7.72 18,4.14 14,3.23V5.29C16.89,6.15 19,8.83 19,12M16.5,12C16.5,10.23 15.5,8.71 14,7.97V10.18L16.45,12.63C16.5,12.43 16.5,12.21 16.5,12Z",
  volume_high:
    "M14,3.23V5.29C16.89,6.15 19,8.83 19,12C19,15.17 16.89,17.84 14,18.7V20.77C18,19.86 21,16.28 21,12C21,7.72 18,4.14 14,3.23M16.5,12C16.5,10.23 15.5,8.71 14,7.97V16C15.5,15.29 16.5,13.76 16.5,12M3,9V15H7L12,20V4L7,9H3Z",
  chevron_down: "M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z",
  expand: "M10,21V19H6.41L10.91,14.5L9.5,13.09L5,17.59V14H3V21H10M14.5,10.91L19,6.41V10H21V3H14V5H17.59L13.09,9.5L14.5,10.91Z",
  collapse: "M19.5,3.09L15,7.59V4H13V11H20V9H16.41L20.91,4.5L19.5,3.09M4,13V15H7.59L3.09,19.5L4.5,20.91L9,16.41V20H11V13H4Z",
  battery: "M16.67,4H15V2H9V4H7.33A1.33,1.33 0 0,0 6,5.33V20.67C6,21.4 6.6,22 7.33,22H16.67A1.33,1.33 0 0,0 18,20.67V5.33C18,4.6 17.4,4 16.67,4Z",
  history:
    "M13.5,8H12V13L16.28,15.54L17,14.33L13.5,12.25V8M13,3A9,9 0 0,0 4,12H1L4.96,16.03L9,12H6A7,7 0 0,1 13,5A7,7 0 0,1 20,12A7,7 0 0,1 13,19C11.07,19 9.32,18.21 8.06,16.94L6.64,18.36C8.27,20 10.5,21 13,21A9,9 0 0,0 22,12A9,9 0 0,0 13,3",
  info: "M11,9H13V7H11M12,20C7.59,20 4,16.41 4,12C4,7.59 7.59,4 12,4C16.41,4 20,7.59 20,12C20,16.41 16.41,20 12,20M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M11,17H13V11H11V17Z",
  clock:
    "M12,20A8,8 0 0,0 20,12A8,8 0 0,0 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20M12,2A10,10 0 0,1 22,12A10,10 0 0,1 12,22C6.47,22 2,17.5 2,12A10,10 0 0,1 12,2M12.5,7V12.25L17,14.92L16.25,16.15L11,13V7H12.5Z",
  video_off: "M3.27,2L2,3.27L4.73,6H4A1,1 0 0,0 3,7V17A1,1 0 0,0 4,18H16C16.2,18 16.39,17.92 16.54,17.82L19.73,21L21,19.73M21,6.5L17,10.5V7A1,1 0 0,0 16,6H9.82L21,17.18V6.5Z",
  full: "M5,5H10V7H7V10H5V5M14,5H19V10H17V7H14V5M17,14H19V19H14V17H17V14M10,17V19H5V14H7V17H10Z",
  full_exit: "M14,14H19V16H16V19H14V14M5,14H10V19H8V16H5V14M8,5H10V10H5V8H8V5M19,8V10H14V5H16V8H19Z",
  pip: "M19,11H11V17H19V11M23,19V5C23,3.88 22.1,3 21,3H3A2,2 0 0,0 1,5V19A2,2 0 0,0 3,21H21A2,2 0 0,0 23,19M21,19H3V4.97H21V19Z",
  close: "M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z",
  alert: "M13 14H11V9H13M13 18H11V16H13M1 21H23L12 2L1 21Z",
  minus: "M19,13H5V11H19V13Z",
  camera_switch:
    "M20 4H16.8L15 2H9L7.2 4H4C2.9 4 2 4.9 2 6V18C2 19.1 2.9 20 4 20H20C21.1 20 22 19.1 22 18V6C22 4.9 21.1 4 20 4M9.9 4H14.1L15.9 6H20V18H4V6H8.1M15 11H9V8.5L5.5 12L9 15.5V13H15V15.5L18.5 12L15 8.5V11Z",
  film: "M18,9H16V7H18M18,13H16V11H18M18,17H16V15H18M8,9H6V7H8M8,13H6V11H8M8,17H6V15H8M18,3V5H16V3H8V5H6V3H4V21H6V19H8V21H16V19H18V21H20V3H18Z",
  send: "M2,21L23,12L2,3V10L17,12L2,14V21Z",
};
