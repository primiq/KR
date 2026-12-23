// What Babylon adds to its own classes from separate files. The published build takes from Babylon only the files the game
// names (scripts/babylon-deep-imports.mjs), so what is reached through a method or by name alone has to be named here.
// Missing one shows up only when it is used: as "x is not a function", an undefined result, or a call that does nothing.
// `?babylonparts` in the address prints the ones that are not in.
import "@babylonjs/core/Misc/symbolMetadataPolyfill";
// (without these two no picture loads at all)
import "@babylonjs/core/Misc/fileTools";
import "@babylonjs/core/Misc/tools";
// the engine: textures from canvases, raw data and cube maps, drawing to several targets at once, reading pixels back
import "@babylonjs/core/Engines/AbstractEngine/abstractEngine.cubeTexture";
import "@babylonjs/core/Engines/AbstractEngine/abstractEngine.query";
import "@babylonjs/core/Engines/AbstractEngine/abstractEngine.texture";
import "@babylonjs/core/Engines/Extensions/engine.alpha";
import "@babylonjs/core/Engines/Extensions/engine.cubeTexture";
import "@babylonjs/core/Engines/Extensions/engine.debugging";
import "@babylonjs/core/Engines/Extensions/engine.dynamicTexture";
import "@babylonjs/core/Engines/Extensions/engine.multiRender";
import "@babylonjs/core/Engines/Extensions/engine.prefilteredCubeTexture";
import "@babylonjs/core/Engines/Extensions/engine.query";
import "@babylonjs/core/Engines/Extensions/engine.rawTexture";
import "@babylonjs/core/Engines/Extensions/engine.readTexture";
import "@babylonjs/core/Engines/Extensions/engine.renderTarget";
import "@babylonjs/core/Engines/Extensions/engine.renderTargetCube";
import "@babylonjs/core/Engines/Extensions/engine.renderTargetTexture";
import "@babylonjs/core/Engines/Extensions/engine.uniformBuffer";
// the scene's helpers: picking, thin instances, animation, the sky's light as spherical harmonics, collisions
import "@babylonjs/core/Animations/animatable";
import "@babylonjs/core/Animations/animation";
import "@babylonjs/core/Collisions/collisionCoordinator";
import "@babylonjs/core/Culling/ray";
import "@babylonjs/core/Gamepads/gamepadSceneComponent";
import "@babylonjs/core/Materials/Textures/baseTexture.polynomial";
import "@babylonjs/core/Meshes/instancedMesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
// the extra passes: shadows, layers, post-processing, depth, ambient occlusion's prepass
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import "@babylonjs/core/Layers/effectLayerSceneComponent";
import "@babylonjs/core/Layers/layerSceneComponent";
import "@babylonjs/core/PostProcesses/passPostProcess";
import "@babylonjs/core/PostProcesses/postProcess";
import "@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent";
import "@babylonjs/core/Rendering/boundingBoxRenderer";
import "@babylonjs/core/Rendering/depthRenderer";
import "@babylonjs/core/Rendering/depthRendererSceneComponent";
import "@babylonjs/core/Rendering/geometryBufferRenderer";
import "@babylonjs/core/Rendering/geometryBufferRendererSceneComponent";
import "@babylonjs/core/Rendering/outlineRenderer";
import "@babylonjs/core/Rendering/prePassRendererSceneComponent";
import "@babylonjs/core/Rendering/subSurfaceSceneComponent";
// the shaders those draw with. Babylon would fetch each one when it is first needed: a file at a time while loading, and
// for the rest in the middle of a game (after an update of the site, not at all)
import "@babylonjs/core/Shaders/bloomMerge.fragment";
import "@babylonjs/core/Shaders/chromaticAberration.fragment";
import "@babylonjs/core/Shaders/circleOfConfusion.fragment";
import "@babylonjs/core/Shaders/color.fragment";
import "@babylonjs/core/Shaders/color.vertex";
import "@babylonjs/core/Shaders/default.fragment";
import "@babylonjs/core/Shaders/default.vertex";
import "@babylonjs/core/Shaders/depthOfFieldMerge.fragment";
import "@babylonjs/core/Shaders/extractHighlights.fragment";
import "@babylonjs/core/Shaders/fxaa.fragment";
import "@babylonjs/core/Shaders/fxaa.vertex";
import "@babylonjs/core/Shaders/geometry.fragment";
import "@babylonjs/core/Shaders/geometry.vertex";
import "@babylonjs/core/Shaders/glowBlurPostProcess.fragment";
import "@babylonjs/core/Shaders/glowMapGeneration.fragment";
import "@babylonjs/core/Shaders/glowMapGeneration.vertex";
import "@babylonjs/core/Shaders/glowMapMerge.fragment";
import "@babylonjs/core/Shaders/glowMapMerge.vertex";
import "@babylonjs/core/Shaders/grain.fragment";
import "@babylonjs/core/Shaders/hdrFiltering.fragment";
import "@babylonjs/core/Shaders/hdrFiltering.vertex";
import "@babylonjs/core/Shaders/imageProcessing.fragment";
import "@babylonjs/core/Shaders/kernelBlur.fragment";
import "@babylonjs/core/Shaders/kernelBlur.vertex";
import "@babylonjs/core/Shaders/layer.fragment";
import "@babylonjs/core/Shaders/layer.vertex";
import "@babylonjs/core/Shaders/particles.fragment";
import "@babylonjs/core/Shaders/particles.vertex";
import "@babylonjs/core/Shaders/pass.fragment";
import "@babylonjs/core/Shaders/passCube.fragment";
import "@babylonjs/core/Shaders/pbr.fragment";
import "@babylonjs/core/Shaders/pbr.vertex";
import "@babylonjs/core/Shaders/procedural.vertex";
import "@babylonjs/core/Shaders/shadowMap.fragment";
import "@babylonjs/core/Shaders/shadowMap.vertex";
import "@babylonjs/core/Shaders/sharpen.fragment";
import "@babylonjs/core/Shaders/ssao2.fragment";
import "@babylonjs/core/Shaders/ssaoCombine.fragment";
import "@babylonjs/core/Shaders/ShadersInclude/defaultUboDeclaration";
import "@babylonjs/core/Shaders/ShadersInclude/geometryUboDeclaration";
import "@babylonjs/core/Shaders/ShadersInclude/geometryRenderingFragment";
import "@babylonjs/core/Shaders/ShadersInclude/kernelBlurVaryingDeclaration";
import "@babylonjs/core/Shaders/ShadersInclude/lightsFragmentFunctions";
import "@babylonjs/core/Shaders/ShadersInclude/shadowMapFragmentSoftTransparentShadow";
import "@babylonjs/materials/sky/sky.vertex";

if (new URLSearchParams(location.search).has("babylonparts")) void import("@babylonjs/core/Misc/checkMissingImports").then((m) => console.warn(m.CheckMissingImports()));
