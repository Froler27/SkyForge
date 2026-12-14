const API = 'https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks';
const FORMATS = {glb:2,obj:1,stl:3,fbx:4,usdz:5};
const MODELS = [
  {id:'seed3d', provider:'volcengine', model:'doubao-seed3d-2-0-260328', minImages:1, maxImages:1, text:false, formats:['glb','obj','usd','usdz'], price:[2.4,2.4]},
  {id:'hyper3d', provider:'volcengine', model:'hyper3d-gen2-260112', minImages:0, maxImages:5, text:true, formats:['glb','obj','usdz','fbx','stl'], price:[1.8,1.8]},
  {id:'hitem3d', provider:'volcengine', model:'hitem3d-2-0-251223', minImages:1, maxImages:4, text:false, formats:Object.keys(FORMATS), price:[5.8,13.05]},
];
export const arkEndpoint = API;
export function createRegistry() {
  const adapters = new Map();
  return {
    register(adapter) {
      if (!adapter?.id || !adapter?.build || !adapter?.estimate || adapters.has(adapter.id)) throw new Error('Invalid or duplicate model adapter');
      adapters.set(adapter.id, adapter); return this;
    },
    get(id) { const x=adapters.get(id); if(!x) throw new Error('Unknown model: '+id); return x; },
    list() {return [...adapters.values()].map(({build,estimate,...metadata})=>metadata);}
  };
}
const choice = (v,allowed,label) => {if(!allowed.includes(v)) throw new Error('Invalid '+label+': '+v);return v;};
const image = (v, data) => {
  if(typeof v !== 'string' || !v.length) throw new Error('Invalid image source');
  if(data && /^data:image\/(png|jpeg|webp|bmp|tiff|gif);base64,[A-Za-z0-9+/=]+$/.test(v))return v;
  let url;try{url=new URL(v);}catch{throw new Error('Image must be an HTTPS URL or supported image data URI');}
  if(url.protocol!=='https:' || url.username || url.password) throw new Error('Image must use HTTPS without credentials');
  return v;
};
export function buildArkRequest(meta, input={}) {
  const {prompt='',images=[],views,format='glb',detail='medium',material='PBR',meshMode='Quad',resolution='1536',geometryOnly=false}=input;
  if(!Array.isArray(images)||images.length>meta.maxImages||images.length<meta.minImages) throw new Error('Invalid image count for '+meta.id);
  if(typeof prompt!=='string'||(!meta.text&&prompt.trim())||prompt.length>400||prompt.includes('--'))throw new Error('Unsupported prompt: only Hyper3D accepts text (up to 400 characters; no parameter flags)');
  if(meta.text&&!prompt.trim()&&!images.length)throw new Error('Provide a prompt or reference image');
  choice(format,meta.formats,'format');
  let args;
  if(meta.id==='seed3d') {
    args='--subdivisionlevel '+choice(detail,['low','medium','high'],'detail')+' --fileformat '+format;
    if(geometryOnly)throw new Error('Seed3D always generates textured output');
  } else if(meta.id==='hyper3d') {
    args=[prompt.trim(),'--mesh_mode '+choice(meshMode,['Raw','Quad'],'meshMode'),'--material '+(geometryOnly?'None':choice(material,['PBR','Shaded','All','None'],'material')),'--subdivisionlevel '+choice(detail,['low','medium','high'],'detail'),'--fileformat '+format].filter(Boolean).join(' ');
  } else {
    args='--ff '+FORMATS[format]+' --resolution '+choice(resolution,['1536','1536pro'],'resolution')+' --request_type '+(geometryOnly?1:3);
    if(images.length>1 || views!==undefined) {
      if(typeof views!=='string'||!/^[01]{4}$/.test(views)||[...views].filter(x=>x==='1').length!==images.length)throw new Error('Hitem3D requires correct 4-bit view mask (front/back/left/right) for multiview');
      args+=' --multi_images_bit '+views;
    }
  }
  return {model:meta.model,content:[{type:'text',text:args},...images.map(v=>({type:'image_url',image_url:{url:image(v,meta.id!=='hitem3d')}}))]};
}
export function defaultRegistry() {
  const registry=createRegistry();
  for(const meta of MODELS)registry.register({...meta, build:input=>buildArkRequest(meta,input),estimate:(input={})=>{
    buildArkRequest(meta,input);
    if(meta.id!=='hitem3d')return meta.price[0];
    return input.resolution==='1536pro'?(input.geometryOnly?8.7:13.05):(input.geometryOnly?5.8:10.15);
  }});
  return registry;
}
