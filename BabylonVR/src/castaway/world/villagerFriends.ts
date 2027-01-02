// What the villagers think of you: a little number for each of them, and a few things they remember. It only ever grows. It is
// each player's own (kept in the character's save, like the swaps), so friends in one world each make their own friends, and
// nothing of it is sent. Only the counting and the words are here; world/villagers.ts says them.

/** how much it takes to be a friend, a good friend, family */
export const TIERS = [10, 25, 45];
const TOP = 99, N = 6;
/** what each is worth */
export const WORTH = { chat: 1, swap: 2, gift: 4, tune: 1, duet: 4, house: 8, houses: 2, home: 12 };
/** things they remember (bits): a house, playing with Pip, a home before midnight, then a bit for each kind of present */
export const HOUSE = 0, DUET = 1, MIDNIGHT = 2, GIFT = 3;
export const PRESENTS: [string, string][] = [['bed', 'bed'], ['lantern', 'lantern'], ['flower_pot', 'flower pot'], ['rug', 'rug'], ['table', 'table'], ['flag', 'flag'], ['lounger', 'lounger'], ['cat_bed', 'little bed'], ['drum', 'drum'], ['torch', 'torch'], ['campfire', 'campfire'], ['picture_frame', 'picture'], ['flower', 'flower'], ['sapling', 'tree']];

/** said once, when you become a friend, a good friend, family */
export const RISE: [string, string, string][] = [
  ['I have decided something. You are my friend. You do not have to do anything about it.', 'You are my GOOD friend now. I save the nicest flowers for you. Ask me any day!', 'I told the moss about you. The moss says you are family.'],
  ['Hey! I think we are friends now. Are we? We are!', 'You are the best friend I ever had. I keep the good fish for you, just so you know.', 'I am making a song about you. It is not finished. It is very long already.'],
  ['You never step on me. That is how I know you are a friend.', 'Good friends tell each other secrets. Mine is: my nose knows when rain is coming. Just ask!', 'If you ever shrink, you can live with me. That is what family is.'],
  ['Hm. I do not say this often. Friend.', 'You have earned an old one\'s secrets. I know where the ore sleeps. Come and ask me.', 'I have no grandchild as good as you. Do not tell the grandchildren.'],
  ['We used to be afraid of people. Not of you, though. Friend?', 'We look after your plants when you are out. It was my idea!', 'I do not remember our first family. But I think it felt like this.'],
  ['My sister said it first, but I thought it first: you are our friend.', 'I found a place where the best coconuts fall. I will keep you some!', 'When I was a ghost I had no one to sing for. Now I sing for you.'],
];
const DAYS: [string, string, string][] = [
  ['Hello, friend! Mind the moss, it is thinking.', 'There you are! I was hoping it was you.', 'Family! Good day, good day!'],
  ['Hello again, friend!', 'You! Good, now it is a good day.', 'My favourite person! Sit down, sit down!'],
  ['Oh, hello, friend!', 'I heard your feet. I know your feet.', 'I smelled you from the shelter. In a nice way.'],
  ['Good day, friend.', 'Ah. The day improves.', 'Come here, child of my heart. Good to see you.'],
  ['Hello, friend! Look, I am walking!', 'We were just talking about you. Nice things!', 'Hello, family! I like saying that.'],
  ['Hello, friend!', 'Lark and you, you and Lark. Good friends!', 'You are home! We like it when you are home.'],
];
const BACK: string[] = ['You are back! I counted the days. I can count to four, so: four.', 'You came back! I have a new fish to tell you about!', 'Oh, you are back! I kept your footprints safe.', 'There you are. The fire was a little smaller without you.', 'You came back! People do come back. Good.', 'You are back! We sang a little so you would find the way.'];

const nums = (v: unknown, top: number) => Array.from({ length: N }, (_, i) => { const q = Array.isArray(v) ? Number(v[i]) : 0; return q > 0 && q <= top ? q : 0; });
export interface FriendSave { t?: unknown; m?: unknown; c?: unknown; f?: unknown; n?: unknown; at?: unknown }

export class Friends {
  /** how fond of you each is; what each remembers; hours until a chat counts again, and until the next favour */
  private trust = Array(N).fill(0) as number[]; private mind = Array(N).fill(0) as number[];
  private chat = Array(N).fill(0) as number[]; private favour = Array(N).fill(0) as number[]; private tune = 0;
  private rises = Array(N).fill(0) as number[];
  /** hours on the game's clock since you were last at the camp; you have been gone for long */
  private gone = 0; private missed = false;

  tier(i: number) { let n = 0; for (const t of TIERS) if (this.trust[i] >= t) n++; return n; }
  add(i: number, n: number) { const was = this.tier(i); this.trust[i] = Math.min(TOP, this.trust[i] + n); if (this.tier(i) > was) this.rises[i] = this.tier(i); }
  /** something to remember: only the first time counts */
  keep(i: number, bit: number, n: number): boolean { if (this.mind[i] & (1 << bit)) return false; this.mind[i] |= 1 << bit; this.add(i, n); return true; }
  has(i: number, bit: number) { return !!(this.mind[i] & (1 << bit)); }
  /** a present set down by their house (false: they have had one, or it is nothing to them) */
  present(i: number, kind: string) { const k = PRESENTS.findIndex((p) => p[0] === kind); return k >= 0 && this.keep(i, GIFT + k, WORTH.gift); }
  swapped(i: number) { this.add(i, WORTH.swap); }
  /** you stayed for a whole tune, or played along (once a day; true: you never did before) */
  heard(i: number, along: boolean): boolean { const first = along && this.keep(i, DUET, WORTH.duet); if (this.tune > 0) return first; this.tune = 20; this.add(i, along && !first ? 2 * WORTH.tune : WORTH.tune); return first; }

  hours(h: number, near: boolean) {
    for (let i = 0; i < N; i++) { this.chat[i] = Math.max(0, this.chat[i] - h); this.favour[i] = Math.max(0, this.favour[i] - h); } this.tune = Math.max(0, this.tune - h);
    if (near) { if (this.gone > 48) this.missed = true; this.gone = 0; } else this.gone += h;
  }
  /** they know you, and you have been away: what the nearest says (once) */
  back(i: number): string | null { if (!this.missed) return null; this.missed = false; return this.trust[i] > 0 ? BACK[i] : null; }
  /** the day's first words to you (null: you have talked today, or hardly know each other) */
  hello(i: number, r = Math.random()): string | null {
    if (this.chat[i] > 0) return null; const t = this.tier(i); this.chat[i] = 20; this.add(i, WORTH.chat); if (!t) return null;
    const l = this.memories(i), n = Math.floor(r * 2 * l.length); return l.length && r < 0.5 ? l[Math.min(l.length - 1, n)] : DAYS[i][t - 1];
  }
  /** what one of them may bring up */
  memories(i: number): string[] {
    const out: string[] = [], old = i === 3;
    if (this.has(i, HOUSE)) out.push(old ? 'I still think of the day that roof went on. Dry knees, friend. Dry knees.' : 'Remember when you built my house? I do. I remember it every time I go in.');
    if (this.has(i, DUET)) out.push('Remember when you played along with me? I still hum it.');
    if (this.has(i, MIDNIGHT)) out.push('You finished our house before midnight. We counted every plank.');
    PRESENTS.forEach(([k, name], n) => { if (this.has(i, GIFT + n)) out.push(k === 'sapling' ? 'The tree you planted by our house is a good tree. I told it so.' : old ? `That ${name} you brought us. I look at it every morning.` : `I said good morning to the ${name} you gave us. It did not answer. I like it anyway.`); });
    return out;
  }
  /** you have just become more to this one: its words (once) */
  risen(i: number): string | null { const t = this.rises[i]; if (!t) return null; this.rises[i] = 0; return RISE[i][t - 1]; }
  /** a good friend does you a favour a day */
  owes(i: number) { return this.tier(i) >= 2 && this.favour[i] <= 0; }
  did(i: number) { this.favour[i] = 22; }

  pack(now = Date.now()): FriendSave { const r = (v: number[]) => v.map((q) => +q.toFixed(1)); return { t: [...this.trust], m: [...this.mind], c: r(this.chat), f: r(this.favour), n: +this.gone.toFixed(1), at: now }; }
  /** `swaps`, `gifts`: from a save older than this, when they had only traded */
  unpack(d: FriendSave | null | undefined, swaps: number[] = [], gifts = 0, now = Date.now()) {
    this.trust = d ? nums(d.t, TOP) : swaps.map((s, i) => Math.min(TIERS[1] - 1, s * WORTH.swap + (i < 4 ? gifts * 2 : 0)));
    this.mind = nums(d?.m, 2 ** 30).map(Math.floor); this.chat = nums(d?.c, 24); this.favour = nums(d?.f, 24); this.rises.fill(0); this.tune = 0; if (!d) for (let i = 0; i < N; i++) this.rises[i] = this.tier(i);
    const at = Number(d?.at) || 0, n = Number(d?.n); this.gone = n > 0 && n < 1e5 ? n : 0; this.missed = at > 0 && now - at > 2 * 864e5;
  }
}

/** a direction on the map in words (north is -z) */
export const toward = (dx: number, dz: number) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
