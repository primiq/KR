// Babylon's headset support, loaded only where there is a headset (main.ts asks the browser first).
import { type Scene, WebXRDefaultExperience, type WebXRDefaultExperienceOptions } from "@babylonjs/core";
// (named here because the published build leaves out what nobody names, see render/babylonParts.ts: the controllers the
//  browser may report, and the loader the hand tracking asks for its model)
import "@babylonjs/core/XR/motionController/webXRGenericMotionController";
import "@babylonjs/core/XR/motionController/webXRGenericHandController";
import "@babylonjs/core/XR/motionController/webXRHTCViveMotionController";
import "@babylonjs/core/XR/motionController/webXRMicrosoftMixedRealityController";
import "@babylonjs/core/XR/motionController/webXROculusHandController";
import "@babylonjs/core/XR/motionController/webXROculusTouchMotionController";
import "@babylonjs/core/Loading/Plugins/babylonFileLoader";

export const startXR = (scene: Scene, options: WebXRDefaultExperienceOptions) => WebXRDefaultExperience.CreateAsync(scene, options);
