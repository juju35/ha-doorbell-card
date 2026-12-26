// ── Whether a stream plays ───────────────────────────────────────────────────
// A video that waits for its next frame longer than this has lost its stream
export const DB_WAITING_MS = 3000;

// Tells when a player shows its stream, and when it loses it: `said(true)` with the first frame, `said(false)` when another
// player takes over or the stream drops (emptied: the player starts again; its track muted: nothing received any more;
// waiting: no frame for a while), `said(true)` once it plays again. It listens to the player only: nothing more is asked
// of the camera. `stream`: the element the players are in; `media()`: its <video> or <img> of now.
export const dbWatchPlay = (stream, media, said) => {
  let video = null;
  let track = null;
  let wait;
  const say = (on) => {
    clearTimeout(wait);
    said(on);
  };
  const watch = (el) => {
    if (el?.localName !== "video" || el === video) return;
    video = el;
    const mine = () => video === el && stream.isConnected && media() === el;
    const back = () => mine() && el.readyState >= 2 && say(true);
    const lost = () => mine() && say(false);
    const follow = () => {
      const t = el.srcObject?.getVideoTracks?.()[0];
      if (!t || t === track) return;
      track = t;
      t.addEventListener("mute", () => track === t && lost());
      t.addEventListener("unmute", () => track === t && back());
    };
    follow();
    el.addEventListener("emptied", lost);
    el.addEventListener("waiting", () => {
      clearTimeout(wait);
      wait = setTimeout(() => el.readyState < 3 && lost(), DB_WAITING_MS);
    });
    el.addEventListener("playing", () => {
      follow();
      back();
    });
  };
  stream.addEventListener("load", () => {
    say(true);
    watch(media());
  });
  stream.addEventListener("player-changed", () => say(false));
};
