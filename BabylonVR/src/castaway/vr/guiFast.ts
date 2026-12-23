// Babylon's GUI, when something marks a whole panel as changed (its size, moving it to another texture), has every control
// with a font of its own refresh everything inside it, and each of those everything inside it again: for a board of nested
// boxes that grew to seconds. One pass over the lot is enough: a control inside a refresh works out only its own font.
import { Container, Control } from "@babylonjs/gui";

type Inner = { _prepareFont(): void; _markAllAsDirty(): void; getDescendants(): Control[] };
const none = () => [];
let inside = false;

const control = Control.prototype as unknown as Inner, container = Container.prototype as unknown as Inner;
const prepareFont = control._prepareFont, markAll = container._markAllAsDirty;
const once = (f: () => void) => { inside = true; try { f(); } finally { inside = false; } };

control._prepareFont = function (this: Inner) {
    if (!inside) { once(() => prepareFont.call(this)); return; }
    this.getDescendants = none;
    try { prepareFont.call(this); } finally { delete (this as Partial<Inner>).getDescendants; }
};
container._markAllAsDirty = function (this: Inner) {
    if (inside) markAll.call(this); else once(() => markAll.call(this));
};
