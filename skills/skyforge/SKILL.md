---
name: skyforge
description: Generate, inspect, preview and process 3D assets with SkyForge.
---
For paid generation, call skyforge_list_models and skyforge_estimate_cost first. The user configures provider credentials in DSH Plugins → SkyForge; never ask for a key in chat. Explain provider, model, prompt/reference images, output format and estimated cost, then rely on native one-shot approval before skyforge_generate. Save the task ID; use skyforge_task_status and skyforge_download. Never blindly resubmit after a timeout.

For local assets, use SkyForge bundle page → 3D 资产预览 to open GLB/glTF files in the browser. The viewer reads local File objects only and does not upload them. For .gltf, select the .gltf plus all referenced .bin and image files; prefer GLB when available. It reports mesh/vertex/triangle/material/texture/animation counts and scene-unit dimensions. It supports orbit, pan, zoom, standard views, wireframe, and glTF animation clips.

Blender workflow:
1. Call skyforge_blender_info to detect the local Blender installation. If not found, tell the user to install Blender or set SKYFORGE_BLENDER_PATH; never download or install Blender automatically.
2. Before inspecting or changing a local asset, describe exact input/output paths and operation. Blender tools request one-shot approval.
3. Use skyforge_blender_inspect for geometry, dimensions, materials, texture image sizes, and animation-action inspection.
4. Use skyforge_blender_render_views for front/back/left/right Cycles renders. It creates a new output folder; never overwrite existing images.
5. Use skyforge_blender_export_glb to create a separate GLB. Keep decimateRatio at 1 unless the user approves polygon reduction; do not decimate meshes with shape keys.
6. skyforge_blender_run_python executes arbitrary local Blender Python. Treat it as high risk: explain that it can read/write local files and perform any operation available to Blender, show the full script and SHA-256, and require one-shot approval. Never conceal code or bypass approval.

For plugin maintenance, use the SkyForge package detail page's 检查更新 action. The update checker compares the GitHub main commit's package version with the installed version. DSH can safely update a Git-installed bundle only when its saved Git dependency is pinned to a full 40-character commit. If the page offers a one-time migration command, run that command to switch from a branch reference to the pinned commit; subsequent version updates use the DSH plugin manager's updateBundle operation and its confirmation/rollback flow. Bump package.json SemVer for every release.

Do not reveal API keys, upload private files, or silently retry paid generation. Do not claim a ZIP is an extracted GLB. Distinguish browser preview from Blender validation/rendering. Blender is optional and must already be installed.
