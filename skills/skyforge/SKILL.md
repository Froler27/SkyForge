---
name: skyforge
description: Generate, inspect, preview and process 3D assets with SkyForge.
---
For paid generation, call skyforge_list_models and skyforge_estimate_cost first. The user configures provider credentials in DSH Plugins → SkyForge; never ask for a key in chat. Explain provider, model, prompt/reference images, output format and estimated cost, then rely on native one-shot approval before skyforge_generate. Save the task ID; use skyforge_task_status, skyforge_wait (bounded polling) and skyforge_download (one-shot approval). Never blindly resubmit after a timeout.

Multi-view references:
- Prefer named fields front, back, left, right, top in skyforge_estimate_cost and skyforge_generate. All images represent the same asset, not separate generation tasks. Ask the user to identify ambiguous views; never infer directions from file names alone when uncertain.
- Choose Hyper3D for 1–5 local JPG/JPEG/PNG or HTTPS references (including front/right/top); it receives ordered references, not explicit camera labels. Choose Hitem3D for 1–4 front/back/left/right HTTPS URLs; the adapter builds its mask automatically. Hitem3D has no top-view field and no local upload API. Never silently drop or substitute images. Seed3D accepts exactly one image.
- Native tools require absolute paths on the DSH Host or accessible HTTPS URLs; do not use inline Base64, browser blob URLs, or invent an attachment path. If a chat attachment lacks a Host-accessible path, ask the user to save it locally. Never upload private images to third-party storage automatically.
- For an equal-cell composite sheet, explicitly establish the grid layout with the user: e.g. front,back;left,right (rows separated by semicolon, columns by comma), front,right,top (single row), front,right;top,skip (empty cell). Use skyforge_prepare_views to split into PNG files in a new directory, with one-shot local approval. For converting a single WebP to PNG, use the single corresponding view name as layout. This requires Blender. Do not pretend to detect a layout or remove text and borders automatically; ask for separate crops if irregular.
- Pass the returned referenceViews paths into the corresponding named generation fields. Estimate first without reading files or accessing Ark. Native generation approval shows each path or HTTPS URL; only after approval may local bytes be read and sent to the provider. Never repeat generation just because the provider is slow; use its existing task ID.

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
