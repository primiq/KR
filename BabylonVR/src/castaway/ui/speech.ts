// The villagers' speech bubbles: what one of them says stands on a card over its head, out in the world. You see it when you look
// that way, and a tree or a wall in front hides it like anything else.
import * as THREE from "three";

/** somebody talking: who, what, and the top of their head */
export interface Line { id: number; name: string; text: string; more: boolean; x: number; y: number; z: number }

const W = 640, H = 512;
/** one card: drawn when the words change */
class Card {
    readonly s: THREE.Sprite;
    private readonly c = document.createElement("canvas");
    private readonly t: THREE.CanvasTexture;
    private was = "";
    constructor(root: THREE.Object3D) {
        this.c.width = W; this.c.height = H; this.t = new THREE.CanvasTexture(this.c);
        this.s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.t, transparent: true, depthWrite: false })); this.s.userData.solid = true; this.s.visible = false; root.add(this.s);
    }
    draw(l: Line) {
        const key = l.name + l.text + l.more; if (key === this.was) return; this.was = key;
        const g = this.c.getContext("2d")!, rows: string[] = []; g.clearRect(0, 0, W, H); g.font = "600 46px system-ui, sans-serif";
        for (const w of l.text.split(" ")) { const k = rows.length - 1; if (k >= 0 && g.measureText(`${rows[k]} ${w}`).width < W - 76) rows[k] += ` ${w}`; else rows.push(w); }
        const wide = Math.min(W - 12, Math.max(230, ...rows.map((r) => g.measureText(r).width)) + 70), tall = 78 + rows.length * 54, y0 = H - 30 - tall, x0 = (W - wide) / 2;
        g.fillStyle = "#fffcf0"; g.strokeStyle = "#6b5236"; g.lineWidth = 5; g.beginPath(); g.roundRect(x0, y0, wide, tall, 30); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(W / 2 - 20, y0 + tall - 3); g.lineTo(W / 2, H - 4); g.lineTo(W / 2 + 20, y0 + tall - 3); g.fill(); g.stroke();
        g.textAlign = "center"; g.fillStyle = "#8a5a2a"; g.font = "700 34px system-ui, sans-serif"; g.fillText(l.name + (l.more ? " ..." : ""), W / 2, y0 + 42);
        g.fillStyle = "#33261a"; g.font = "600 46px system-ui, sans-serif"; rows.forEach((r, i) => g.fillText(r, W / 2, y0 + 96 + i * 54)); this.t.needsUpdate = true;
    }
}

export class Speech {
    private readonly cards: Card[];
    private shown = 0;
    constructor(root: THREE.Object3D, private readonly eye: () => { x: number; z: number }) { this.cards = [0, 1, 2, 3, 4, 5, 6].map(() => new Card(root)); }

    set(lines: readonly Line[]) {
        // (there, though empty, for the first few frames: so that everything to draw them is ready before the first word)
        const first = this.shown < 4; if (first) this.shown++;
        for (const c of this.cards) c.s.visible = first;
        for (const l of lines) {
            const c = this.cards[l.id]; c.draw(l); c.s.visible = true;
            // (a little larger further off, to be read from there too)
            const e = this.eye(), w = Math.min(3.4, 1.15 + 0.17 * Math.hypot(e.x - l.x, e.z - l.z)); c.s.scale.set(w, w * H / W, 1); c.s.position.set(l.x, l.y + (w * H / W) / 2, l.z);
        }
    }
}
