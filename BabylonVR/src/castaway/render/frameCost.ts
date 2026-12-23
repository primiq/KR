import type { AbstractMesh, Scene } from "@babylonjs/core";

/** Only the meshes that are switched on are looked at when each frame picks what is in view: about half are hidden (levels, spare LODs). Nothing drawn changes. */
export function onlyShownMeshes(scene: Scene): void {
    const list = { data: [] as AbstractMesh[], length: 0 };
    scene.getActiveMeshCandidates = () => {
        const all = scene.meshes, d = list.data;
        let n = 0;
        for (let i = 0; i < all.length; i++) if (all[i].isEnabled()) d[n++] = all[i];
        // (the tail let go, so a disposed mesh is not kept alive)
        d.length = n;
        list.length = n;
        return list;
    };
}
