// Makes a character model small for the way over the network (meshopt compression, WebP pictures). The geometry comes out as
// good as it went in: positions keep 15 bits, and the game turns every packed number back into a plain float when it loads
// the model (render/unpackModel.ts), because the mirror and the arm code read the arrays raw.
// Used by build-bora.mjs. For the hands, after build-hands.py: node scripts/pack-models.mjs src/castaway/assets/hands/hands.glb
import { NodeIO, VertexLayout } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { reorder, textureCompress } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { statSync } from "node:fs";
import { pathToFileURL } from "node:url";

export async function packModel(path, out = path) {
    await MeshoptEncoder.ready;
    await MeshoptDecoder.ready;
    const before = statSync(path).size;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder })
        .setVertexLayout(VertexLayout.SEPARATE);
    const doc = await io.read(path);
    if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === "EXT_meshopt_compression")) { console.log(path, "is packed already"); return; }
    await doc.transform(reorder({ encoder: MeshoptEncoder, target: "size" }), textureCompress({ encoder: sharp, targetFormat: "webp", quality: 92, effort: 100 }));
    // (weights as bytes that still add up to one)
    const seen = new Set(), w = [0, 0, 0, 0];
    for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
        const W = p.getAttribute("WEIGHTS_0");
        if (!W || seen.has(W)) continue;
        seen.add(W);
        const a = new Uint8Array(W.getCount() * 4);
        for (let i = 0; i < W.getCount(); i++) {
            W.getElement(i, w);
            const b = w.map((x) => Math.round(x * 255));
            b[w.indexOf(Math.max(...w))] += 255 - (b[0] + b[1] + b[2] + b[3]);
            a.set(b, i * 4);
        }
        W.setArray(a).setNormalized(true);
    }
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
    await io.write(out, doc);
    console.log(out, before, "->", statSync(out).size);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const f of process.argv.slice(2)) await packModel(f);
