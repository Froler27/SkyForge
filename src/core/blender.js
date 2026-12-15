import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readdir,realpath,rm,stat,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,extname,join,resolve,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
import {localImageMime,VIEW_ORDER} from './references.js';

const MODEL_EXTENSIONS=new Set(['.glb','.gltf']);
const MAX_MODEL_BYTES=1024*1024*1024;
const RESULT_MARKER='SKYFORGE_RESULT:';
const INSPECT_SCRIPT=String.raw`import bpy, json, sys
from mathutils import Vector
args=sys.argv[sys.argv.index("--")+1:]
with open(args[0], "r", encoding="utf-8") as f: cfg=json.load(f)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=cfg["inputPath"])
depsgraph=bpy.context.evaluated_depsgraph_get()
mesh_count=0; vertices=0; triangles=0; skinned=0
materials={}; textures={}
mins=Vector((float("inf"),float("inf"),float("inf")))
maxs=Vector((float("-inf"),float("-inf"),float("-inf")))
for obj in bpy.context.scene.objects:
    if obj.type != "MESH": continue
    mesh_count += 1
    if obj.find_armature() is not None: skinned += 1
    evaluated=obj.evaluated_get(depsgraph)
    mesh=evaluated.to_mesh()
    mesh.calc_loop_triangles()
    vertices += len(mesh.vertices)
    triangles += len(mesh.loop_triangles)
    for vertex in mesh.vertices:
        point=evaluated.matrix_world @ vertex.co
        mins.x=min(mins.x,point.x); mins.y=min(mins.y,point.y); mins.z=min(mins.z,point.z)
        maxs.x=max(maxs.x,point.x); maxs.y=max(maxs.y,point.y); maxs.z=max(maxs.z,point.z)
    evaluated.to_mesh_clear()
    for material in obj.data.materials:
        if material is None: continue
        materials[material.name]={"metallic":round(float(material.metallic),4),"roughness":round(float(material.roughness),4)}
        if material.use_nodes and material.node_tree:
            for node in material.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image:
                    textures[node.image.name]={"width":int(node.image.size[0]),"height":int(node.image.size[1])}
animations=sum(1 for action in bpy.data.actions)
dimensions=[0,0,0] if mesh_count == 0 else [round(maxs.x-mins.x,5),round(maxs.y-mins.y,5),round(maxs.z-mins.z,5)]
result={"ok":True,"file":cfg["inputPath"],"objects":len(bpy.context.scene.objects),"meshes":mesh_count,"vertices":vertices,"triangles":triangles,"skinnedMeshes":skinned,"materials":materials,"textures":textures,"animationActions":animations,"dimensions":dimensions,"blender":bpy.app.version_string}
print("SKYFORGE_RESULT:"+json.dumps(result,ensure_ascii=False))
`;
const RENDER_SCRIPT=String.raw`import bpy, json, sys, os
from mathutils import Vector
args=sys.argv[sys.argv.index("--")+1:]
with open(args[0], "r", encoding="utf-8") as f: cfg=json.load(f)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=cfg["inputPath"])
objects=[obj for obj in bpy.context.scene.objects if obj.type=="MESH"]
if not objects: raise RuntimeError("No mesh objects found in the imported asset")
depsgraph=bpy.context.evaluated_depsgraph_get()
points=[]
for obj in objects:
    evaluated=obj.evaluated_get(depsgraph)
    mesh=evaluated.to_mesh()
    points.extend([evaluated.matrix_world @ vertex.co for vertex in mesh.vertices])
    evaluated.to_mesh_clear()
if not points: raise RuntimeError("The imported asset contains no vertices")
mins=Vector((min(p.x for p in points),min(p.y for p in points),min(p.z for p in points)))
maxs=Vector((max(p.x for p in points),max(p.y for p in points),max(p.z for p in points)))
center=(mins+maxs)*0.5
size=maxs-mins
span=max(size.x,size.y,size.z,0.1)
scene=bpy.context.scene
scene.render.engine="CYCLES"
scene.cycles.samples=int(cfg["samples"])
scene.cycles.use_denoising=True
scene.render.resolution_x=int(cfg["resolution"])
scene.render.resolution_y=int(cfg["resolution"])
scene.render.resolution_percentage=100
scene.render.image_settings.file_format="PNG"
scene.render.image_settings.color_mode="RGBA"
scene.render.film_transparent=False
scene.view_settings.view_transform="AgX"
world=scene.world or bpy.data.worlds.new("SkyForge World")
scene.world=world
world.use_nodes=True
world.node_tree.nodes["Background"].inputs["Color"].default_value=(0.075,0.09,0.12,1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value=0.55
def aim(obj, target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()
def area(name, location, energy, color, size):
    data=bpy.data.lights.new(name,"AREA"); data.energy=energy; data.color=color; data.shape="DISK"; data.size=size
    obj=bpy.data.objects.new(name,data); scene.collection.objects.link(obj); obj.location=location; aim(obj,center)
area("SkyForge Key",center+Vector((span*2.8,-span*3.2,span*4.0)),span*span*1800,(1.0,0.82,0.63),span*2.2)
area("SkyForge Fill",center+Vector((-span*3.0,-span*1.2,span*1.2)),span*span*850,(0.55,0.72,1.0),span*2.8)
area("SkyForge Rim",center+Vector((span*0.5,span*3.0,span*3.0)),span*span*1400,(1.0,0.92,0.78),span*1.8)
cam_data=bpy.data.cameras.new("SkyForge Camera")
camera=bpy.data.objects.new("SkyForge Camera",cam_data)
scene.collection.objects.link(camera);scene.camera=camera
cam_data.type="ORTHO";cam_data.ortho_scale=span*1.65
directions={"front":Vector((0,-1,0)),"back":Vector((0,1,0)),"left":Vector((-1,0,0)),"right":Vector((1,0,0))}
files=[]
for name,direction in directions.items():
    camera.location=center+direction*(span*3.2)+Vector((0,0,span*0.12))
    aim(camera,center)
    scene.render.filepath=os.path.join(cfg["outputDirectory"],cfg["baseName"]+"-"+name+".png")
    bpy.ops.render.render(write_still=True)
    files.append(scene.render.filepath)
result={"ok":True,"input":cfg["inputPath"],"outputDirectory":cfg["outputDirectory"],"files":files,"resolution":cfg["resolution"],"samples":cfg["samples"],"engine":"Cycles","blender":bpy.app.version_string}
print("SKYFORGE_RESULT:"+json.dumps(result,ensure_ascii=False))
`;
const EXPORT_SCRIPT=String.raw`import bpy, json, sys, os
args=sys.argv[sys.argv.index("--")+1:]
with open(args[0], "r", encoding="utf-8") as f: cfg=json.load(f)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=cfg["inputPath"])
ratio=float(cfg["decimateRatio"])
if ratio < 0.999999:
    for obj in [item for item in bpy.context.scene.objects if item.type=="MESH"]:
        if obj.data.shape_keys:
            raise RuntimeError("Decimation is not enabled for meshes with shape keys")
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True); bpy.context.view_layer.objects.active=obj
        modifier=obj.modifiers.new("SkyForge Decimate","DECIMATE")
        modifier.ratio=ratio
        bpy.ops.object.modifier_apply(modifier=modifier.name)
bpy.ops.export_scene.gltf(filepath=cfg["outputPath"],export_format="GLB",export_apply=True,export_materials="EXPORT",export_image_format="AUTO",export_animations=True)
result={"ok":True,"input":cfg["inputPath"],"output":cfg["outputPath"],"bytes":os.path.getsize(cfg["outputPath"]),"decimateRatio":ratio,"blender":bpy.app.version_string}
print("SKYFORGE_RESULT:"+json.dumps(result,ensure_ascii=False))
`;
const PREPARE_VIEWS_SCRIPT=String.raw`import bpy, json, sys, os
import numpy as np
args=sys.argv[sys.argv.index("--")+1:]
with open(args[0], "r", encoding="utf-8") as f: cfg=json.load(f)
source=bpy.data.images.load(cfg["inputPath"], check_existing=False)
w,h=source.size
if not w or not h or w*h>32*1024*1024: raise RuntimeError("Invalid image dimensions or image exceeds 32 megapixels")
if source.channels!=4: raise RuntimeError("Expected RGBA decoded image")
pixels=np.empty(w*h*4,dtype=np.float32)
source.pixels.foreach_get(pixels)
pixels=pixels.reshape(h,w,4)
rows=cfg["layout"]; nr=len(rows); nc=len(rows[0])
files={}
for r,row in enumerate(rows):
    for c,view in enumerate(row):
        if view=="skip": continue
        x0=c*w//nc; x1=(c+1)*w//nc
        y0=h-(r+1)*h//nr; y1=h-r*h//nr
        cw=x1-x0; ch=y1-y0
        if cw<=0 or ch<=0 or cw*ch>=4096*4096: raise RuntimeError("Each crop must be nonempty and below 4096 x 4096 total pixels")
        crop=bpy.data.images.new(view,width=cw,height=ch,alpha=True,float_buffer=False)
        crop.colorspace_settings.name=source.colorspace_settings.name
        crop.pixels.foreach_set(np.ascontiguousarray(pixels[y0:y1,x0:x1,:]).ravel())
        crop.file_format="PNG"
        crop.filepath_raw=os.path.join(cfg["outputDirectory"],view+".png")
        crop.save()
        if os.path.getsize(crop.filepath_raw)>30*1024*1024: raise RuntimeError("PNG exceeds 30 MiB")
        files[view]=crop.filepath_raw
        bpy.data.images.remove(crop)
print("SKYFORGE_RESULT:"+json.dumps({"ok":True,"outputDirectory":cfg["outputDirectory"],"referenceViews":files,"width":w,"height":h},ensure_ascii=False))
`;
export const BLENDER_SCRIPT_SOURCES={inspect:INSPECT_SCRIPT,render:RENDER_SCRIPT,export:EXPORT_SCRIPT,prepareViews:PREPARE_VIEWS_SCRIPT};

async function findBlenderExecutable(){
 const configured=process.env.SKYFORGE_BLENDER_PATH;
 if(configured){const file=resolve(configured);const info=await stat(file).catch(()=>null);if(info?.isFile())return file;throw new Error('SKYFORGE_BLENDER_PATH points to a missing Blender executable: '+file);}
 const candidates=[];
 if(process.platform==='win32'){
  const roots=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean);
  for(const root of roots){
   candidates.push(join(root,'Blender Foundation','Blender','blender.exe'));
   const folder=join(root,'Blender Foundation');
   try{for(const entry of await readdir(folder))candidates.push(join(folder,entry,'blender.exe'));}catch{}
  }
 }else if(process.platform==='darwin')candidates.push('/Applications/Blender.app/Contents/MacOS/Blender');
 else candidates.push('/usr/bin/blender','/usr/local/bin/blender','/snap/bin/blender');
 for(const dir of (process.env.PATH||'').split(process.platform==='win32'?';':':').filter(Boolean))candidates.push(join(dir,process.platform==='win32'?'blender.exe':'blender'));
 for(const candidate of candidates){const info=await stat(candidate).catch(()=>null);if(info?.isFile())return candidate;}
 throw new Error('Blender was not found. Install Blender or set SKYFORGE_BLENDER_PATH to its executable.');
}
function runProcess(file,args,{timeoutMs=600000,signal,maxOutputBytes=2*1024*1024}={}){
 return new Promise((resolvePromise,reject)=>{
  if(signal?.aborted){reject(signal.reason||new Error('Operation aborted'));return;}
  const child=spawn(file,args,{windowsHide:true,stdio:['ignore','pipe','pipe']});
  let stdout='',stderr='',total=0,timedOut=false,overflow=false,settled=false,forceTimer;
  const terminate=()=>{try{child.kill('SIGTERM');}catch{}forceTimer=setTimeout(()=>{try{child.kill('SIGKILL');}catch{}},2000);forceTimer.unref?.();};
  const abort=()=>terminate();
  const timer=setTimeout(()=>{timedOut=true;terminate();},timeoutMs);timer.unref?.();
  signal?.addEventListener('abort',abort,{once:true});
  const append=(current,chunk)=>{total+=chunk.length;if(total>maxOutputBytes){overflow=true;terminate();return current;}return current+chunk.toString('utf8');};
  child.stdout.on('data',chunk=>{stdout=append(stdout,chunk);});
  child.stderr.on('data',chunk=>{stderr=append(stderr,chunk);});
  child.on('error',error=>{if(settled)return;settled=true;clearTimeout(timer);clearTimeout(forceTimer);signal?.removeEventListener('abort',abort);reject(error);});
  child.on('close',code=>{
   if(settled)return;settled=true;clearTimeout(timer);clearTimeout(forceTimer);signal?.removeEventListener('abort',abort);
   if(signal?.aborted){reject(signal.reason||new Error('Operation aborted'));return;}
   if(timedOut){reject(new Error('Blender timed out after '+timeoutMs+' ms'));return;}
   if(overflow){reject(new Error('Blender output exceeded the '+maxOutputBytes+' byte safety limit'));return;}
   if(code!==0){reject(new Error('Blender exited with code '+code+': '+stderr.slice(-5000)));return;}
   resolvePromise({stdout,stderr,code});
  });
 });
}
async function validateInput(inputPath){
 if(typeof inputPath!=='string'||!inputPath.trim())throw new Error('inputPath is required');
 if(!MODEL_EXTENSIONS.has(extname(inputPath).toLowerCase()))throw new Error('Only .glb and .gltf files are supported');
 const file=await realpath(resolve(inputPath)),info=await stat(file);
 if(!info.isFile()||info.size>MAX_MODEL_BYTES)throw new Error('Input must be a regular GLB/glTF file no larger than 1 GiB');
 return file;
}
async function ensureNewFile(file){
 const target=resolve(file);
 await mkdir(dirname(target),{recursive:true});
 await writeFile(target,'',{flag:'wx'});
 return target;
}
async function ensureNewDirectory(directory){
 const target=resolve(directory);
 await mkdir(dirname(target),{recursive:true});
 await mkdir(target);
 return target;
}
async function runScript(script,payload,{timeoutMs=600000,signal}={}){
 const temp=await mkdtemp(join(tmpdir(),'skyforge-blender-')),scriptPath=join(temp,'task.py'),payloadPath=join(temp,'input.json');
 try{
  await writeFile(scriptPath,script,'utf8');await writeFile(payloadPath,JSON.stringify(payload),'utf8');
  const executable=await findBlenderExecutable();
  const result=await runProcess(executable,['--background','--factory-startup','--python',scriptPath,'--',payloadPath],{timeoutMs,signal});
  const line=result.stdout.split(/\r?\n/).find(value=>value.startsWith(RESULT_MARKER));
  if(!line)throw new Error('Blender completed without a SkyForge result marker. Output: '+result.stdout.slice(-3000));
  return {...JSON.parse(line.slice(RESULT_MARKER.length)),stdout:result.stdout.slice(-12000),stderr:result.stderr.slice(-12000)};
 }finally{await rm(temp,{recursive:true,force:true});}
}
export async function blenderInfo(){
 const executable=await findBlenderExecutable(),result=await runProcess(executable,['--version'],{timeoutMs:15000,maxOutputBytes:64*1024});
 return {available:true,executable,version:result.stdout.split(/\r?\n/)[0].trim()};
}
export async function inspectBlenderAsset(inputPath,{signal}={}){
 const file=await validateInput(inputPath);
 return runScript(INSPECT_SCRIPT,{inputPath:file},{signal,timeoutMs:180000});
}
export async function renderBlenderViews(inputPath,{outputDirectory,resolution=1024,samples=32,signal}={}){
 const file=await validateInput(inputPath);
 if(!Number.isInteger(resolution)||resolution<256||resolution>4096)throw new Error('resolution must be an integer from 256 to 4096');
 if(!Number.isInteger(samples)||samples<8||samples>256)throw new Error('samples must be an integer from 8 to 256');
 const baseName=basename(file,extname(file)).replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,80)||'asset';
 const directory=await ensureNewDirectory(outputDirectory||join(dirname(file),baseName+'-views'));
 return runScript(RENDER_SCRIPT,{inputPath:file,outputDirectory:directory,resolution,samples,baseName},{signal,timeoutMs:900000});
}
export async function exportBlenderGlb(inputPath,outputPath,{decimateRatio=1,signal}={}){
 const file=await validateInput(inputPath);
 if(typeof decimateRatio!=='number'||!Number.isFinite(decimateRatio)||decimateRatio<0.1||decimateRatio>1)throw new Error('decimateRatio must be between 0.1 and 1');
 const target=resolve(outputPath);
 if(extname(target).toLowerCase()!=='.glb')throw new Error('outputPath must end with .glb');
 await ensureNewFile(target);
 try{return await runScript(EXPORT_SCRIPT,{inputPath:file,outputPath:target,decimateRatio},{signal,timeoutMs:900000});}
 catch(error){await rm(target,{force:true});throw error;}
}
export async function runBlenderPython(script,{timeoutSeconds=120,signal}={}){
 if(typeof script!=='string'||!script.trim()||script.length>8000)throw new Error('script must contain 1 to 8000 characters');
 if(!Number.isInteger(timeoutSeconds)||timeoutSeconds<10||timeoutSeconds>600)throw new Error('timeoutSeconds must be from 10 to 600');
 const temp=await mkdtemp(join(tmpdir(),'skyforge-blender-python-')),scriptPath=join(temp,'user-script.py');
 try{
  await writeFile(scriptPath,script,'utf8');const executable=await findBlenderExecutable();
  const result=await runProcess(executable,['--background','--factory-startup','--python',scriptPath],{timeoutMs:timeoutSeconds*1000,signal,maxOutputBytes:2*1024*1024});
  return {ok:true,version:result.stdout.split(/\r?\n/).find(line=>line.startsWith('Blender '))||'unknown',stdout:result.stdout.slice(-16000),stderr:result.stderr.slice(-8000),scriptSha256:createHash('sha256').update(script).digest('hex')};
 }finally{await rm(temp,{recursive:true,force:true});}
}

export function viewSheetPlan(inputPath,layout,outputDirectory){
 localImageMime(inputPath);
 if(typeof layout!=='string'||layout.length>100)throw new Error('Layout must be a grid such as front,right,top or front,back;left,right');
 const rows=layout.split(';').map(row=>row.split(',').map(view=>view.trim().toLowerCase()));
 if(rows.length>5||rows[0].length>5||rows.some(row=>row.length!==rows[0].length))throw new Error('Layout must be a rectangular grid of at most 5 by 5 cells');
 const cells=rows.flat(),views=cells.filter(view=>view!=='skip');
 if(!views.length||views.some(view=>!VIEW_ORDER.includes(view))||new Set(views).size!==views.length)throw new Error('Layout must contain unique front/back/left/right/top views, or skip for unused cells');
 if(outputDirectory!==undefined&&(!isAbsolute(outputDirectory)||/^[\\/]{2}|[\x00-\x1f\x7f]/.test(outputDirectory)))throw new Error('Output directory must be an absolute local path');
 const directory=outputDirectory||join(dirname(inputPath),basename(inputPath,extname(inputPath))+'-views');
 return {inputPath,layout:rows,outputDirectory:directory};
}
export async function prepareViewSheet(inputPath,{layout,outputDirectory,signal}={}){
 const plan=viewSheetPlan(inputPath,layout,outputDirectory);
 const info=await stat(inputPath);
 if(!info.isFile()||info.size<=0||info.size>30*1024*1024)throw new Error('Source must be a nonempty image file no larger than 30 MiB');
 signal?.throwIfAborted();
 const directory=await ensureNewDirectory(plan.outputDirectory);
 try{
  const result=await runScript(PREPARE_VIEWS_SCRIPT,{...plan,outputDirectory:directory},{signal,timeoutMs:180000});
  return {ok:true,outputDirectory:directory,referenceViews:result.referenceViews,width:result.width,height:result.height};
 }catch(error){await rm(directory,{recursive:true,force:true});throw error;}
}
