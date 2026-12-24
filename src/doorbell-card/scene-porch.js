// ---------------------------------------------------------------------------
// The picture of the header: the front of the house, behind the doorbell
// ---------------------------------------------------------------------------
import { cornersSvg, facadeSvg, fadedIn, frameSvg, glowSvg, labelSvg, lanternSvg, leafSvg, muted, pathSvg, personSvg, rectSvg, shadowSvg } from "./scene-kit.js";

const BELL_COLORS = { ringing: "#ef6c00", motion: "#039be5", person: "#039be5" };

// The header, behind the doorbell (the card's own picture, laid over it at x 334): the front of the house, quiet, and what
// goes on. `state`: ringing (sound waves), motion (someone in the field of the camera, faint), person (framed); `device`:
// without a doorbell to show, the front door comes forward.
export const porchScene = (k, { state, device }) => {
  const color = BELL_COLORS[state];
  const door = frameSvg(218, 40, k, 8) + leafSvg(218, 13, 40, 67, k, "#2f6f8f");
  const plate = muted(k, rectSvg(384, 50, 22, 13, "#ffffff", 1.5, 'stroke="#8d98a6" stroke-width="1"') + labelSvg(395, 60, "35", 9, "#24303d"), 0.2);
  const lantern = `<g class="db-lamp">${lanternSvg(395, 26, k, true)}</g>`;
  if (!device) return `${facadeSvg(k, false)}<g transform="translate(70 0)">${door}</g>${lantern}${plate}`;
  let around = color ? glowSvg(334, 42, 130, color, 0.5, 80) : "";
  if (state === "ringing") around += [0, 1].map((i) => `<path class="db-wave w${i}" d="M${298 - i * 13} ${26 - i * 5}q${-8 - i * 2} ${17 + i * 5} 0 ${34 + i * 10}M${370 + i * 13} ${26 - i * 5}q${8 + i * 2} ${17 + i * 5} 0 ${34 + i * 10}" fill="none" stroke="${color}" stroke-width="3.6" stroke-linecap="round"/>`).join("");
  if (state === "motion" || state === "person") {
    const visitor = personSvg(272, k, "#ef6c1a", 58);
    around += pathSvg("M322 20L206 2V80H314Z", color, null, 1, 'opacity=".22"') + (state === "person" ? `${visitor}<g class="db-frame">${cornersSvg(248, 16, 296, 78)}</g>` : `<g class="db-ghost">${visitor}</g>`);
  }
  return fadedIn(muted(k, door, k(0.42, 0.5)), 204, 240) + facadeSvg(k, false) + lantern + plate + around + shadowSvg(334, 24, k);
};
