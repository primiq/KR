import type { Scene } from "@babylonjs/core";
import type { Environment, LocationId, ProgressFn, Quality } from "../environment";

// (apart from environment.ts, which the island game uses too: from here the VR playground's locations stay out of its build)
export async function loadLocation(id: LocationId, scene: Scene, quality: Quality, onProgress: ProgressFn): Promise<Environment> {
    if (id === "island") {
        const { createIsland } = await import("./island");
        return createIsland(scene, quality, onProgress);
    }
    if (id === "forest") {
        const { createForest } = await import("./forest");
        return createForest(scene, quality, onProgress);
    }
    const { createAtrium } = await import("./atrium");
    return createAtrium(scene, quality, onProgress);
}
