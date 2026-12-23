// Loads a character model (bora.glb, hands.glb), packed small by scripts/pack-models.mjs. The packing stores normals, weights
// and colours as small whole numbers; the mirror's skinning and the arm code read the arrays as they are, so every packed
// attribute is turned back into plain floats here, before anybody sees the model (without this the skin came out streaked).
import { BufferAttribute, type Group, type Mesh } from "three";

export async function loadModel(url: string): Promise<{ scene: Group }> {
    // (three's glTF loader comes with the first model, not with the page: nothing before that needs it)
    const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js")]);
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    gltf.scene.traverse((o) => {
        const g = (o as Mesh).geometry;
        if (!g?.attributes) return;
        for (const [name, a] of Object.entries(g.attributes)) {
            if (!a.normalized || a.array instanceof Float32Array) continue;
            const n = a.itemSize, out = new Float32Array(a.count * n);
            for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = a.getComponent(i, k);
            if (name === "normal") for (let i = 0; i < out.length; i += 3) { const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1; out[i] /= l; out[i + 1] /= l; out[i + 2] /= l; }
            g.setAttribute(name, new BufferAttribute(out, n));
        }
    });
    return gltf;
}
