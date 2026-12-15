import React from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
const h=React.createElement, API_KEY_REF='ARK_API_KEY';
const button={border:'1px solid var(--dsw-border, #394150)',borderRadius:8,padding:'8px 12px',background:'var(--dsw-card, #202733)',color:'inherit',cursor:'pointer',font:'inherit'};
const panel={border:'1px solid var(--dsw-border, #333d4b)',borderRadius:12,padding:16,background:'var(--dsw-card, rgba(255,255,255,.025))'};
const muted={color:'var(--dsw-text-secondary, #9aa4b2)',fontSize:13,lineHeight:1.6};
const fmt=n=>Number.isFinite(n)?n.toFixed(3):'—';
function modelStats(root,clips){
 const box=new THREE.Box3().setFromObject(root),size=box.getSize(new THREE.Vector3()),materials=new Set(),textures=new Set();
 let meshes=0,vertices=0,triangles=0,skinned=0;
 const slots=['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap','bumpMap','displacementMap'];
 root.traverse(o=>{if(!o.isMesh&&!o.isSkinnedMesh)return;meshes++;if(o.isSkinnedMesh)skinned++;const p=o.geometry?.attributes?.position;if(p)vertices+=p.count;if(o.geometry?.index)triangles+=Math.floor(o.geometry.index.count/3);else if(p)triangles+=Math.floor(p.count/3);for(const m of (Array.isArray(o.material)?o.material:[o.material])){if(!m)continue;materials.add(m);for(const key of slots)if(m[key]?.isTexture)textures.add(m[key]);}});
 return {meshes,vertices,triangles,materials:materials.size,textures:textures.size,animations:clips.length,skinned,dimensions:{x:size.x,y:size.y,z:size.z}};
}
function disposeTree(root){if(!root)return;root.traverse(o=>{o.geometry?.dispose();for(const m of (Array.isArray(o.material)?o.material:[o.material])){if(!m)continue;for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose();}});}
function LocalModelViewer(){
 const host=React.useRef(null),picker=React.useRef(null),view=React.useRef(null),playingRef=React.useRef(true);
 const [busy,setBusy]=React.useState(false),[error,setError]=React.useState(''),[name,setName]=React.useState(''),[stats,setStats]=React.useState(null),[wire,setWire]=React.useState(false),[clips,setClips]=React.useState([]),[clip,setClip]=React.useState(0),[playing,setPlaying]=React.useState(true),[drag,setDrag]=React.useState(false);
 React.useEffect(()=>{
  const el=host.current;if(!el)return;
  let renderer,controls,pmrem,env,observer,raf;
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x111722);
  const camera=new THREE.PerspectiveCamera(42,1,0.01,10000);camera.position.set(3,2.2,3);
  try{
   renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
   renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;el.appendChild(renderer.domElement);
   pmrem=new THREE.PMREMGenerator(renderer);env=pmrem.fromScene(new RoomEnvironment(),0.04).texture;scene.environment=env;
   scene.add(new THREE.HemisphereLight(0xe4edff,0x34303a,1.6));
   const key=new THREE.DirectionalLight(0xffedcf,3.2);key.position.set(4,7,5);key.castShadow=true;key.shadow.mapSize.set(2048,2048);scene.add(key);
   const fill=new THREE.DirectionalLight(0x9fc7ff,1.4);fill.position.set(-5,3,-4);scene.add(fill);
   const rim=new THREE.DirectionalLight(0xffffff,1.8);rim.position.set(0,5,-6);scene.add(rim);
   const grid=new THREE.GridHelper(10,20,0x657184,0x354052);grid.position.y=-0.01;scene.add(grid);
   controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=0.065;controls.minDistance=0.01;controls.maxDistance=10000;
   const resize=()=>{const w=Math.max(1,el.clientWidth),hh=Math.max(1,el.clientHeight);renderer.setSize(w,hh,false);camera.aspect=w/hh;camera.updateProjectionMatrix();};
   observer=new ResizeObserver(resize);observer.observe(el);resize();
   const clock=new THREE.Clock();
   const tick=()=>{raf=requestAnimationFrame(tick);const dt=Math.min(clock.getDelta(),0.05);if(view.current?.mixer&&playingRef.current)view.current.mixer.update(dt);controls.update();renderer.render(scene,camera);};
   view.current={renderer,scene,camera,controls,root:null,mixer:null,floor:null,distance:4,target:new THREE.Vector3()};tick();
  }catch(e){setError('无法初始化 WebGL：'+(e?.message||String(e)));}
  return ()=>{if(raf)cancelAnimationFrame(raf);observer?.disconnect();controls?.dispose();if(view.current?.root)disposeTree(view.current.root);if(view.current?.floor){view.current.floor.geometry.dispose();view.current.floor.material.dispose();}view.current=null;env?.dispose?.();pmrem?.dispose();renderer?.dispose();if(renderer?.domElement?.parentNode===el)el.removeChild(renderer.domElement);};
 },[]);
 React.useEffect(()=>{playingRef.current=playing;const m=view.current?.mixer;if(m)for(const a of m._actions||[])a.paused=!playing;},[playing]);
 React.useEffect(()=>{const m=view.current?.mixer;if(!m||!clips.length)return;m.stopAllAction();if(clips[clip])m.clipAction(clips[clip]).reset().play();},[clip,clips]);
 React.useEffect(()=>{const root=view.current?.root;if(!root)return;root.traverse(o=>{for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m&&'wireframe'in m){m.wireframe=wire;m.needsUpdate=true;}});},[wire]);
 function cameraView(id){const v=view.current;if(!v?.root)return;const dirs={front:[0,0,-1],back:[0,0,1],left:[-1,0,0],right:[1,0,0],top:[0,1,0]},d=dirs[id]||dirs.front;v.camera.up.set(0,1,0);if(id==='top')v.camera.up.set(0,0,-1);v.camera.position.copy(v.target).add(new THREE.Vector3(...d).multiplyScalar(v.distance));v.camera.lookAt(v.target);v.controls.target.copy(v.target);v.controls.update();}
 async function loadFiles(list){
  const files=Array.from(list||[]),main=files.find(f=>/\.(glb|gltf)$/i.test(f.name));
  if(!main){setError('请选择 .glb 或 .gltf；若为 .gltf，请同时选择它引用的 .bin 和贴图文件。');return;}
  setBusy(true);setError('');setStats(null);setClips([]);setName(main.name);const urls=[];
  try{
   const lookup=new Map();
   for(const file of files){const url=URL.createObjectURL(file);urls.push(url);const rel=file.webkitRelativePath||file.name;if(!lookup.has(rel))lookup.set(rel,url);if(!lookup.has(file.name))lookup.set(file.name,url);}
   const manager=new THREE.LoadingManager();
   manager.setURLModifier(raw=>{if(/^(data:|blob:)/i.test(raw))return raw;if(/^https?:/i.test(raw))throw new Error('Remote glTF dependencies are blocked; select local files instead.');let clean=raw.split(/[?#]/,1)[0];try{clean=decodeURIComponent(clean);}catch{}clean=clean.replace(/\\/g,'/').replace(/^\.\//,'');for(const candidate of [clean,clean.split('/').pop()])if(lookup.has(candidate))return lookup.get(candidate);throw new Error('Missing local glTF dependency: '+raw+'. Select all referenced files.');});
   const loader=new GLTFLoader(manager),data=await main.arrayBuffer();
   const gltf=await new Promise((resolve,reject)=>loader.parse(data,'',resolve,reject)),root=gltf.scene||gltf.scenes?.[0];
   if(!root)throw new Error('文件中没有可显示的 glTF Scene。');
   const v=view.current;if(!v)throw new Error('预览器尚未初始化。');
   if(v.root){v.scene.remove(v.root);disposeTree(v.root);}
   root.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(root);if(bounds.isEmpty())throw new Error('模型没有可渲染的网格几何。');
   const center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());const holder=new THREE.Group();holder.add(root);holder.position.sub(center);holder.updateMatrixWorld(true);v.scene.add(holder);v.root=holder;
   const max=Math.max(size.x,size.y,size.z,0.01),floorY=-size.y/2-0.015;
   const floor=new THREE.Mesh(new THREE.PlaneGeometry(max*8,max*8),new THREE.MeshStandardMaterial({color:0x171f2b,roughness:0.92}));floor.rotation.x=-Math.PI/2;floor.position.y=floorY;floor.receiveShadow=true;
   if(v.floor){v.scene.remove(v.floor);v.floor.geometry.dispose();v.floor.material.dispose();}v.floor=floor;v.scene.add(floor);
   v.scene.children.forEach(o=>{if(o.isGridHelper)o.position.y=floorY+0.002;});
   root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
   v.target.set(0,0,0);v.distance=max*2.65;v.camera.near=Math.max(max/1000,0.001);v.camera.far=Math.max(max*100,100);v.camera.position.set(max*1.7,max*1.2,max*2);v.camera.lookAt(0,0,0);v.controls.target.set(0,0,0);v.controls.minDistance=max*0.08;v.controls.maxDistance=max*30;v.controls.update();
   v.mixer=gltf.animations?.length?new THREE.AnimationMixer(root):null;if(v.mixer&&gltf.animations.length)v.mixer.clipAction(gltf.animations[0]).play();
   setClips(gltf.animations||[]);setClip(0);setPlaying(true);playingRef.current=true;setStats(modelStats(root,gltf.animations||[]));
  }catch(e){setError('模型加载失败：'+(e?.message||String(e)));setName('');}
  finally{for(const url of urls)URL.revokeObjectURL(url);setBusy(false);}
 }
 const cell=(label,value)=>h('div',{key:label,style:{padding:'10px 12px',borderRadius:8,background:'var(--dsw-surface, rgba(255,255,255,.035))'}},h('div',{style:muted},label),h('div',{style:{fontSize:17,fontWeight:650,marginTop:3}},value));
 return h('div',{style:{display:'grid',gap:12}},
  h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}},
   h('div',null,h('strong',null,'本地 3D 模型预览'),h('p',{style:{...muted,margin:'4px 0 0'}},'GLB / glTF · Three.js · PBR · 浏览器本地解析，不会上传模型')),
   h('button',{type:'button',style:{...button,background:'var(--dsw-accent, #2563eb)',color:'#fff',borderColor:'transparent'},onClick:()=>picker.current?.click(),disabled:busy},busy?'加载中…':'选择模型文件')),
  h('input',{ref:picker,type:'file',multiple:true,accept:'.glb,.gltf,.bin,.png,.jpg,.jpeg,.webp',style:{display:'none'},onChange:e=>{void loadFiles(e.target.files);e.target.value='';}}),
  h('div',{onDragOver:e=>{e.preventDefault();setDrag(true);},onDragLeave:()=>setDrag(false),onDrop:e=>{e.preventDefault();setDrag(false);void loadFiles(e.dataTransfer.files);},style:{...panel,padding:0,overflow:'hidden',borderColor:drag?'var(--dsw-accent, #4388ff)':'var(--dsw-border, #333d4b)'}},
   h('div',{style:{height:480,minHeight:300,position:'relative',background:'#111722'}},
    h('div',{ref:host,style:{position:'absolute',inset:0}}),
    !stats&&!busy?h('div',{style:{position:'absolute',inset:0,display:'grid',placeItems:'center',pointerEvents:'none',color:'#cbd5e1'}},h('div',{style:{textAlign:'center'}},h('div',{style:{fontSize:38,opacity:.55,marginBottom:8}},'◇'),h('strong',null,'拖入 GLB / glTF 文件'),h('p',{style:{fontSize:13,color:'#8d9aaa'}},'或点击右上角选择模型文件'))):null,
    busy?h('div',{style:{position:'absolute',inset:0,display:'grid',placeItems:'center',background:'rgba(10,15,22,.65)',color:'#fff'}},'正在解析模型与贴图…'):null,
    stats?h('div',{style:{position:'absolute',left:12,bottom:12,padding:'6px 9px',borderRadius:7,background:'rgba(8,12,18,.72)',color:'#dce5ef',fontSize:12}},name):null)),
  h('div',{style:{display:'flex',flexWrap:'wrap',gap:7,alignItems:'center'}},
   ...[['front','前'],['back','后'],['left','左'],['right','右'],['top','顶']].map(([id,label])=>h('button',{key:id,type:'button',style:button,onClick:()=>cameraView(id)},label)),
   h('button',{type:'button',style:button,onClick:()=>setWire(v=>!v)},wire?'关闭线框':'线框'),
   clips.length?h('button',{type:'button',style:button,onClick:()=>setPlaying(v=>!v)},playing?'暂停动画':'播放动画'):null),
  error?h('p',{role:'alert',style:{color:'#e46b6b',fontSize:13,margin:0}},error):null,
  stats?h('div',{style:{...panel,display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(120px,1fr))',gap:8}},
   cell('网格数量',stats.meshes.toLocaleString()),cell('顶点数',stats.vertices.toLocaleString()),cell('三角面',stats.triangles.toLocaleString()),cell('材质',stats.materials.toLocaleString()),cell('贴图',stats.textures.toLocaleString()),cell('动画',stats.animations.toLocaleString()),cell('骨骼网格',stats.skinned.toLocaleString()),cell('尺寸（场景单位）',fmt(stats.dimensions.x)+' × '+fmt(stats.dimensions.y)+' × '+fmt(stats.dimensions.z))):null,
  clips.length?h('div',{style:{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}},h('label',{htmlFor:'skyforge-animation'},'动画片段'),h('select',{id:'skyforge-animation',value:clip,onChange:e=>setClip(Number(e.target.value)),style:button},...clips.map((c,i)=>h('option',{key:i,value:i},c.name||('Animation '+(i+1)))))):null,
  h('p',{style:muted},'提示：GLB 通常内嵌贴图，可直接选择单个文件。对于引用外部资源的 glTF，请同时选择主文件、BIN 和贴图文件。')
 );
}

const SKYFORGE_REPO='Froler27/SkyForge';
function compareSemver(a,b){
 const parse=v=>{const m=String(v||'').match(/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/);return m?m.slice(1,4).map(Number):null;};
 const x=parse(a),y=parse(b);if(!x||!y)return null;
 for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]>y[i]?1:-1;}return 0;
}
async function githubJson(url){
 const response=await fetch(url,{headers:{Accept:'application/vnd.github+json'},cache:'no-store'});
 if(!response.ok)throw new Error('GitHub 请求失败（HTTP '+response.status+'）。');
 return response.json();
}
function SkyForgeUpdateAction({subject,remote}){
 const [phase,setPhase]=React.useState('checking'),[latest,setLatest]=React.useState(null),[source,setSource]=React.useState(''),[canUpdate,setCanUpdate]=React.useState(false),[message,setMessage]=React.useState('正在检查 SkyForge 最新版本…'),[copied,setCopied]=React.useState(false);
 const [error,setError]=React.useState('');
 const busy=phase==='checking'||phase==='updating';
 async function check(){
  setPhase('checking');setError('');setCopied(false);setMessage('正在检查 SkyForge 最新版本…');
  try{
   const [inventory,head]=await Promise.all([
    remote.pluginManager.listBundles({}),
    githubJson('https://api.github.com/repos/'+SKYFORGE_REPO+'/commits/main')
   ]);
   if(!inventory?.ok)throw new Error(inventory?.error?.message||'无法读取 DSH 插件安装信息。');
   const bundle=inventory.value?.find(item=>item.name==='dsh-skyforge');
   if(!bundle||!bundle.installed)throw new Error('DSH Host 没有报告已安装的 dsh-skyforge 组合包。');
   const sha=head?.sha;
   if(typeof sha!=='string'||! /^[0-9a-f]{40}$/i.test(sha))throw new Error('GitHub 没有返回有效的 main commit。');
   const manifest=await githubJson('https://api.github.com/repos/'+SKYFORGE_REPO+'/contents/package.json?ref='+sha);
   if(manifest?.encoding!=='base64'||typeof manifest.content!=='string')throw new Error('无法读取 GitHub 上的 package.json。');
   const bytes=Uint8Array.from(atob(manifest.content.replace(/\s/g,'')),ch=>ch.charCodeAt(0));
   const remotePackage=JSON.parse(new TextDecoder().decode(bytes));
   if(remotePackage.name!=='dsh-skyforge'||typeof remotePackage.version!=='string')throw new Error('远端 package.json 的包名或版本不正确。');
   const current=bundle.version||subject.pkg.version||'';
   const comparison=compareSemver(remotePackage.version,current);
   const pinned=bundle.update==='git';
   setLatest({version:remotePackage.version,sha,spec:'github:'+SKYFORGE_REPO+'#'+sha,current});
   setSource(bundle.source||'未知');
   setCanUpdate(pinned&&comparison===1);
   setPhase('ready');
   if(comparison===1&&!pinned)setMessage('发现新版本 v'+remotePackage.version+'。当前来源是未固定的 Git 分支，DSH 无法安全回滚更新；请先执行一次固定 commit 迁移。');
   else if(comparison===1)setMessage('发现新版本：v'+current+' → v'+remotePackage.version+'。');
   else if(comparison===0)setMessage('SkyForge 已是最新版本 v'+current+(pinned?'。':'；建议固定 Git commit，以启用后续安全更新。'));
   else if(comparison===-1)setMessage('当前安装版本 v'+current+' 高于仓库版本 v'+remotePackage.version+'。');
   else setMessage('无法比较版本号。当前来源：'+(bundle.source||'未知')+'。');
  }catch(e){setPhase('error');setError(e?.message||String(e));setMessage('检查更新失败。');}
 }
 React.useEffect(()=>{void check();},[]);
 async function copyMigration(){
  if(!latest)return;
  const command='dsh plugin --profile desktop add '+latest.spec;
  try{
   await navigator.clipboard.writeText(command);setCopied(true);
  }catch{
   setError('无法访问剪贴板，请手动复制命令：'+command);
  }
 }
 async function update(){
  if(!latest||!canUpdate||busy)return;
  const ok=window.confirm('确认将 SkyForge 从 v'+latest.current+' 更新到 v'+latest.version+'？\n\n更新源：'+latest.spec+'\n\nDSH 将使用插件管理器执行更新；若安装失败，会尝试恢复原版本。');
  if(!ok)return;
  setPhase('updating');setError('');setMessage('正在更新 SkyForge…');
  try{
   const requestId=globalThis.crypto?.randomUUID?.();
   const answer=await remote.pluginManager.updateBundle('dsh-skyforge',latest.version,{spec:latest.spec,...requestId?{requestId}:{}});
   if(!answer?.ok)throw new Error(answer?.error?.message||'DSH 插件管理器拒绝了更新请求。');
   const outcome=answer.value,result=outcome?.result;
   if(result?.application==='failed'||result?.application==='cancelled'){
    const diagnostic=result?.error?.diagnostic||result?.packageResult?.output||result?.error?.code||'更新未完成。';
    if(outcome?.restore?.application==='failed')throw new Error('更新失败，且原版本恢复也失败：'+diagnostic+'；恢复错误：'+(outcome.restore.error?.diagnostic||outcome.restore.packageResult?.output||'未知错误'));
    throw new Error('更新未完成，原版本已保留或恢复：'+diagnostic);
   }
   if(result?.application==='restart-required'){
    setPhase('ready');setMessage('已安装 v'+latest.version+'，需要重启 DSH 后生效。');
   }else if(result?.application==='applied'){
    setPhase('ready');setMessage('SkyForge 已更新到 v'+latest.version+'。如果页面尚未刷新，请重新打开插件页面。');
   }else{
    setPhase('ready');setMessage('更新操作已返回。请刷新插件列表确认当前版本。');
   }
  }catch(e){setPhase('error');setError(e?.message||String(e));setMessage('更新失败。');}
 }
 if(subject?.kind!=='bundle'||subject.pkg?.name!=='dsh-skyforge')return null;
 return h('div',{style:{display:'flex',alignItems:'center',gap:9,flexWrap:'wrap',margin:'4px 0 12px'}},
  h('button',{type:'button',style:{...button,background:'var(--dsw-accent, #2563eb)',color:'#fff',borderColor:'transparent',opacity:busy?0.65:1},disabled:busy,onClick:()=>void check()},phase==='checking'?'检查中…':'检查更新'),
  canUpdate?h('button',{type:'button',style:{...button,background:'var(--dsw-accent, #2563eb)',color:'#fff',borderColor:'transparent'},disabled:busy,onClick:()=>void update()},phase==='updating'?'更新中…':'更新到 v'+latest.version):null,
  latest&&compareSemver(latest.version,latest.current)===1&&!canUpdate?h('button',{type:'button',style:button,onClick:()=>void copyMigration()},copied?'已复制迁移命令':'复制首次更新命令'):null,
  h('span',{role:'status','aria-live':'polite',style:{...muted,flexBasis:'100%'}},message),
  source?h('span',{style:{...muted,flexBasis:'100%',fontSize:11}},'当前安装来源：'+source):null,
  error?h('span',{role:'alert',style:{color:'#e05252',fontSize:12,flexBasis:'100%'}},error):null
 );
}

function ConfigPage({view,remote}){
 const [configured,setConfigured]=React.useState(false),[writable,setWritable]=React.useState(true),[source,setSource]=React.useState(''),[draft,setDraft]=React.useState(''),[loading,setLoading]=React.useState(true),[saving,setSaving]=React.useState(false),[error,setError]=React.useState(''),[notice,setNotice]=React.useState(''),[tab,setTab]=React.useState('settings');
 async function refresh(){setLoading(true);setError('');try{const r=await remote.credentials.describe([API_KEY_REF]);if(!r.ok)throw new Error(r.error?.message||'读取密钥状态失败');const info=r.value?.[API_KEY_REF];if(!info)throw new Error('凭据状态响应缺少 ARK_API_KEY。');setConfigured(Boolean(info.configured));setWritable(Boolean(info.writable));setSource(info.source||'');}catch(e){setError(e?.message||String(e));}finally{setLoading(false);}}
 React.useEffect(()=>{let active=true;const run=async()=>{try{const r=await remote.credentials.describe([API_KEY_REF]);if(!r.ok)throw new Error(r.error?.message||'读取密钥状态失败');const info=r.value?.[API_KEY_REF];if(!info)throw new Error('凭据状态响应缺少 ARK_API_KEY。');if(!active)return;setConfigured(Boolean(info.configured));setWritable(Boolean(info.writable));setSource(info.source||'');setError('');}catch(e){if(active)setError(e?.message||String(e));}finally{if(active)setLoading(false);}};void run();const off=remote.$on?.('credentials/reference-updated',ref=>{if(ref===API_KEY_REF)void run();});return()=>{active=false;if(typeof off==='function')off();};},[]);
 async function save(e){e?.preventDefault?.();const value=draft.trim();if(!value){setError('请先输入 API Key。');return;}setSaving(true);setError('');setNotice('');try{const r=await remote.credentials.set(API_KEY_REF,value);if(!r.ok)throw new Error(r.error?.message||'保存 API Key 失败');setDraft('');setNotice('API Key 已安全保存到 DSH 本机凭据存储。');await refresh();}catch(err){setError(err?.message||String(err));}finally{setSaving(false);}}
 async function clear(){setSaving(true);setError('');setNotice('');try{const r=await remote.credentials.unset(API_KEY_REF);if(!r.ok)throw new Error(r.error?.message||'移除 API Key 失败');setDraft('');setNotice('已移除保存的 API Key。');await refresh();}catch(err){setError(err?.message||String(err));}finally{setSaving(false);}}
 if(view!=='page')return null;
 const tabButton=active=>({...button,background:active?'var(--dsw-accent, #2563eb)':'transparent',color:active?'#fff':'inherit',borderColor:active?'transparent':'var(--dsw-border, #394150)'});
 return h('section',{style:{maxWidth:980,color:'var(--dsw-text, inherit)'}},
  h('div',{style:{display:'flex',alignItems:'center',gap:10,marginBottom:6}},h('span',{'aria-hidden':true,style:{fontSize:22}},'⚒'),h('h3',{style:{margin:0,fontSize:17,fontWeight:650}},'SkyForge · 天工')),
  h('p',{style:muted},'面向 Agent 的通用 3D 资产创作与处理工作台。'),
  h('div',{style:{display:'flex',gap:8,margin:'14px 0 16px'}},h('button',{type:'button',style:tabButton(tab==='settings'),onClick:()=>setTab('settings')},'服务配置'),h('button',{type:'button',style:tabButton(tab==='viewer'),onClick:()=>setTab('viewer')},'3D 资产预览')),
  tab==='viewer'?h(LocalModelViewer):h(React.Fragment,null,
   h('div',{style:panel},
    h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,marginBottom:12}},h('strong',null,'火山方舟（Ark）'),h('span',{style:{fontSize:12,color:loading?'var(--dsw-text-secondary, #999)':configured?'#22a06b':'var(--dsw-text-secondary, #999)'}},loading?'读取状态…':configured?'● 已配置':'○ 未配置')),
    h('form',{onSubmit:save},h('label',{htmlFor:'skyforge-ark-api-key',style:{display:'block',fontSize:13,marginBottom:7}},'API Key'),h('input',{id:'skyforge-ark-api-key',type:'password',value:draft,autoComplete:'new-password',spellCheck:false,placeholder:configured?'已保存（不会回显）；输入新值可替换':'粘贴火山方舟 API Key',disabled:loading||saving||!writable,onChange:e=>setDraft(e.target.value),style:{boxSizing:'border-box',width:'100%',minHeight:40,padding:'9px 12px',borderRadius:8,border:'1px solid var(--dsw-border, #555)',background:'var(--dsw-input, transparent)',color:'inherit',font:'inherit'}}),
     h('p',{style:muted},writable?'密钥只写入本机凭据存储。保存后不会再次显示明文；可随时替换或移除。':'当前密钥来自只读来源：'+(source||'环境配置')+'。请在对应的启动环境中修改。'),
     h('div',{style:{display:'flex',flexWrap:'wrap',gap:8,marginTop:12}},h('button',{type:'submit',disabled:loading||saving||!writable||!draft.trim(),style:{...button,background:'var(--dsw-accent, #2563eb)',color:'#fff',borderColor:'transparent',opacity:loading||saving||!writable||!draft.trim()?0.55:1}},saving?'保存中…':'保存 API Key'),configured&&writable?h('button',{type:'button',disabled:loading||saving,onClick:clear,style:button},'移除密钥'):null,h('button',{type:'button',disabled:loading||saving,onClick:refresh,style:button},'刷新状态')))),
   h('div',{style:{...panel,marginTop:12}},h('strong',null,'当前模型'),h('p',{style:muted},'Seed3D：单图。Hyper3D：1–5 张本机 JPG/PNG 或 HTTPS 图片。Hitem3D：1–4 张前后左右 HTTPS 图片。生成文件默认保存在 SkyForgeAssets。')),
   h('div',{style:{...panel,marginTop:12}},h('strong',null,'多视图生成'),h('p',{style:muted},'在 DSH 对话中提供每张参考图的本机完整路径和视角（前、后、左、右、顶），让 Agent 调用 SkyForge 估价并请求一次性审批。规则拼图可先用 skyforge_prepare_views 本地拆成 PNG；需要 Blender。')),
   h('div',{style:{...panel,marginTop:12}},h('strong',null,'Blender 自动化'),h('p',{style:muted},'安装 Blender 后，DSH Agent 可调用模型检查、四视图 Cycles 渲染、GLB 优化导出和受审批保护的 Blender Python 脚本工具。可通过 SKYFORGE_BLENDER_PATH 指定 Blender 可执行文件。'))),
  error?h('p',{role:'alert',style:{color:'#e05252',fontSize:13}},error):null,
  notice?h('p',{role:'status',style:{color:'#22a06b',fontSize:13}},notice):null
 );
}
export default {inject:['slots','remote','remote.credentials','remote.pluginManager'],apply:function(ctx){const remote=ctx.remote;ctx.slots.inject('plugins.bundle.config',function(){ctx.slots.register({name:'plugins.bundle.config',key:'dsh-skyforge',locale:'skyforge'},function(props){return h(ConfigPage,{...props,remote});});});ctx.slots.inject('plugins.detail.actions',function(){ctx.slots.register({name:'plugins.detail.actions',id:'dsh-skyforge-update',order:-100},function(props){return h(SkyForgeUpdateAction,{...props,remote});});});}};
