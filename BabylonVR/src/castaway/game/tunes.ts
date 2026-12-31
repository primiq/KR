// The tunes Pip knows on the flute (world/villagers.ts plays them): well-known old melodies, all long out of copyright.
// Written as note:beats, one phrase a line, `/` for a breath. Only the thinking is here: a tune turned into notes with a time, a
// length and a strength, the way somebody would play it (not like a machine: leaning on the beat, swelling through a phrase).

/** when (s), how long (s), the note (MIDI), how strongly (0..1), tied to the one before it */
export interface Note { t: number; d: number; m: number; v: number; slur: boolean }
export interface Tune { name: string; bpm: number; up: number; bar: number; text: string; faster?: number }

export const TUNES: Tune[] = [
  { name: "Twinkle, Twinkle, Little Star", bpm: 96, up: 0, bar: 4, text: "C5:1 C5:1 G5:1 G5:1 A5:1 A5:1 G5:2 / F5:1 F5:1 E5:1 E5:1 D5:1 D5:1 C5:2 / G5:1 G5:1 F5:1 F5:1 E5:1 E5:1 D5:2 / G5:1 G5:1 F5:1 F5:1 E5:1 E5:1 D5:2 / C5:1 C5:1 G5:1 G5:1 A5:1 A5:1 G5:2 / F5:1 F5:1 E5:1 E5:1 D5:1 D5:1 C5:3" },
  { name: "Ode to Joy", bpm: 112, up: 5, bar: 4, text: "E5:1 E5:1 F5:1 G5:1 G5:1 F5:1 E5:1 D5:1 / C5:1 C5:1 D5:1 E5:1 E5:1.5 D5:.5 D5:2 / E5:1 E5:1 F5:1 G5:1 G5:1 F5:1 E5:1 D5:1 / C5:1 C5:1 D5:1 E5:1 D5:1.5 C5:.5 C5:2 / D5:1 D5:1 E5:1 C5:1 D5:1 E5:.5 F5:.5 E5:1 C5:1 / D5:1 E5:.5 F5:.5 E5:1 D5:1 C5:1 D5:1 G4:2 / E5:1 E5:1 F5:1 G5:1 G5:1 F5:1 E5:1 D5:1 / C5:1 C5:1 D5:1 E5:1 D5:1.5 C5:.5 C5:3" },
  { name: "Frère Jacques", bpm: 112, up: 5, bar: 4, text: "C5:1 D5:1 E5:1 C5:1 / C5:1 D5:1 E5:1 C5:1 / E5:1 F5:1 G5:2 / E5:1 F5:1 G5:2 / G5:.5 A5:.5 G5:.5 F5:.5 E5:1 C5:1 / G5:.5 A5:.5 G5:.5 F5:.5 E5:1 C5:1 / C5:1 G4:1 C5:2 / C5:1 G4:1 C5:2 / C5:1 D5:1 E5:1 C5:1 / C5:1 D5:1 E5:1 C5:1 / E5:1 F5:1 G5:2 / E5:1 F5:1 G5:2 / G5:.5 A5:.5 G5:.5 F5:.5 E5:1 C5:1 / G5:.5 A5:.5 G5:.5 F5:.5 E5:1 C5:1 / C5:1 G4:1 C5:2 / C5:1 G4:1 C5:3" },
  { name: "Greensleeves", bpm: 140, up: 5, bar: 3, text: "A4:1 C5:2 D5:1 E5:1.5 F#5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1 / C5:2 A4:1 A4:1.5 G#4:.5 A4:1 B4:2 G#4:1 E4:2 / A4:1 C5:2 D5:1 E5:1.5 F#5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1 / C5:1.5 B4:.5 A4:1 G#4:1.5 F#4:.5 G#4:1 A4:6 / G5:3 G5:1.5 F#5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1 / C5:2 A4:1 A4:1.5 G#4:.5 A4:1 B4:2 G#4:1 E4:3 / G5:3 G5:1.5 F#5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1 / C5:1.5 B4:.5 A4:1 G#4:1.5 F#4:.5 G#4:1 A4:6" },
  { name: "Auld Lang Syne", bpm: 92, up: 0, bar: 4, text: "C5:1 F5:1.5 F5:.5 F5:1 A5:1 G5:1.5 F5:.5 G5:1 A5:1 / F5:1.5 F5:.5 A5:1 C6:1 D6:3 / D6:1 C6:1.5 A5:.5 A5:1 F5:1 G5:1.5 F5:.5 G5:1 A5:1 / F5:1.5 D5:.5 D5:1 C5:1 F5:3 / D6:1 C6:1.5 A5:.5 A5:1 F5:1 G5:1.5 F5:.5 G5:1 D6:1 / C6:1.5 A5:.5 A5:1 C6:1 D6:3 / D6:1 C6:1.5 A5:.5 A5:1 F5:1 G5:1.5 F5:.5 G5:1 A5:1 / F5:1.5 D5:.5 D5:1 C5:1 F5:4" },
  { name: "Amazing Grace", bpm: 84, up: 0, bar: 3, text: "D5:1 G5:2 B5:.5 G5:.5 B5:2 A5:1 G5:2 E5:1 D5:2 / D5:1 G5:2 B5:.5 G5:.5 B5:2 A5:1 D6:4 / B5:1 D6:2 B5:.5 G5:.5 B5:2 A5:1 G5:2 E5:1 D5:2 / D5:1 G5:2 B5:.5 G5:.5 B5:2 A5:1 G5:4" },
  { name: "Morning Mood", bpm: 144, up: 0, bar: 6, text: "G5:1 E5:1 D5:1 C5:1 D5:1 E5:1 G5:1 E5:1 D5:1 C5:1 D5:.5 E5:.5 D5:.5 E5:.5 / G5:1 E5:1 G5:1 A5:1 E5:1 A5:1 G5:1 E5:1 D5:1 C5:3 / G5:1 E5:1 D5:1 C5:1 D5:1 E5:1 G5:1 E5:1 D5:1 C5:1 D5:.5 E5:.5 D5:.5 E5:.5 / G5:1 E5:1 G5:1 A5:1 E5:1 A5:1 G5:1 E5:1 D5:1 C5:6" },
  { name: "In the Hall of the Mountain King", bpm: 190, up: 3, bar: 4, faster: 0.55, text: Array(3).fill("A4:1 B4:1 C5:1 D5:1 E5:1 C5:1 E5:2 / D#5:1 B4:1 D#5:2 D5:1 A#4:1 D5:2 / A4:1 B4:1 C5:1 D5:1 E5:1 C5:1 E5:1 A5:1 / G5:1 E5:1 C5:1 E5:1 G5:4").join(" / ") },
  { name: "Swan Lake", bpm: 168, up: 5, bar: 8, text: "F#5:4 B4:1 C#5:1 D5:1 E5:1 / F#5:3 D5:1 F#5:3 D5:1 / F#5:3 B4:1 D5:1 B4:1 G4:1 D5:1 / B4:5 E5:1 D5:1 C#5:1 / F#5:4 B4:1 C#5:1 D5:1 E5:1 / F#5:3 D5:1 F#5:3 D5:1 / F#5:3 B4:1 D5:1 B4:1 G4:1 D5:1 / B4:7" },
  { name: "Row, Row, Row Your Boat", bpm: 184, up: 0, bar: 6, text: Array(2).fill("C5:3 C5:3 / C5:2 D5:1 E5:3 / E5:2 D5:1 E5:2 F5:1 G5:6 / C6:1 C6:1 C6:1 G5:1 G5:1 G5:1 E5:1 E5:1 E5:1 C5:1 C5:1 C5:1 / G5:2 F5:1 E5:2 D5:1 C5:6").join(" / ") },
  { name: "Brahms' Lullaby", bpm: 78, up: 0, bar: 3, text: "E5:.5 E5:.5 G5:2 / E5:.5 E5:.5 G5:2 / E5:.5 G5:.5 C6:1 B5:1.5 A5:.5 A5:1 G5:1 / D5:.5 E5:.5 F5:1 D5:1 / D5:.5 E5:.5 F5:2 / D5:.5 F5:.5 B5:.5 A5:.5 G5:1 B5:1 C6:2 / C5:.5 C5:.5 C6:2 A5:.5 F5:.5 G5:2 / E5:.5 C5:.5 F5:1 G5:1 A5:1 G5:2 / C5:.5 C5:.5 C6:2 A5:.5 F5:.5 G5:2 / E5:.5 C5:.5 F5:1 E5:1 D5:1 C5:3" },
];

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function notesOf(tune: Tune): Note[] {
  const out: Note[] = [], phrases = tune.text.split(" / ").map((p) => p.split(" ")), all = phrases.flat().length;
  let t = 0, beat = 0, n = 0;
  // (an upbeat: the first bar starts after it)
  const first = phrases[0].map((w) => +w.split(":")[1]), lead = tune.bar === 3 && first[0] === 1 ? 1 : tune.name === "Auld Lang Syne" ? 1 : tune.name.startsWith("Brahms") ? 1 : 0;
  phrases.forEach((p, k) => {
    let was = -1;
    p.forEach((w, i) => {
      const [, l, s, o, len] = /^([A-G])(#?)(\d):([\d.]+)$/.exec(w)!, m = STEP[l] + (s ? 1 : 0) + 12 * (+o + 1) + tune.up, b = +len, x = i / Math.max(1, p.length - 1);
      // (a breath before the next phrase, and the last notes of all slow down)
      const end = i === p.length - 1, last = k === phrases.length - 1, slow = last && p.length - i <= 4 ? 1 + 0.09 * (4 - (p.length - i)) : 1, d = ((b * 60) / tune.bpm) * (1 - (tune.faster ?? 0) * 0.6 * (n / all)) * slow, on = ((beat - lead) % tune.bar + tune.bar) % tune.bar < 0.01;
      out.push({ t, d: end ? Math.max(d * 0.6, d - 0.22) : m === was ? d * 0.93 : d, m, v: Math.min(1, 0.66 + 0.2 * Math.sin(Math.PI * Math.min(1, x * 0.9 + 0.1)) + (on ? 0.09 : 0) + (b >= 2 ? 0.05 : 0)), slur: i > 0 && m !== was && !on });
      t += d; beat += b; was = m; n++;
    });
  });
  return out;
}
