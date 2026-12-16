/** Four short synthesized sounds. No files. Silent until the visitor has clicked, and whenever it's turned off. */
const KEY = "codepin.sound";
let on = localStorage.getItem(KEY) !== "off";
let ctx: AudioContext | undefined;
export const soundOn = () => on;
export function setSound(v: boolean) { on = v; localStorage.setItem(KEY, v ? "on" : "off"); }

function tone(freq: number, to: number, ms: number, gain: number, type: OscillatorType, at = 0) {
  const c = ctx!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + ms / 1000);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + ms / 1000 + 0.02);
}

export function play(name: "tick" | "fit" | "jam" | "take") {
  if (!on || !navigator.userActivation?.hasBeenActive) return;
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    if (name === "tick") tone(1900, 900, 35, 0.04, "square");
    if (name === "fit") { tone(170, 55, 150, 0.35, "sine"); tone(1250, 700, 45, 0.07, "triangle"); tone(1880, 1860, 260, 0.03, "sine", 0.05); }
    if (name === "jam") { tone(120, 60, 130, 0.3, "sawtooth"); tone(96, 70, 170, 0.22, "square", 0.09); }
    if (name === "take") tone(720, 130, 260, 0.12, "sine");
  } catch { /* no audio device */ }
}
