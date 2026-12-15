import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {isAbsolute,extname} from 'node:path';

export const VIEW_ORDER=['front','back','left','right','top'];
const MIME={'.jpg':'jpeg','.jpeg':'jpeg','.png':'png','.webp':'webp','.bmp':'bmp','.tiff':'tiff','.tif':'tiff','.gif':'gif'};
const MAX_BYTES=30*1024*1024;
const DATA=/^data:image\/([a-z]+);base64,([A-Za-z0-9+/]+={0,2})$/;
export function normalizeReferences(meta,input={}){
 const named=VIEW_ORDER.filter(view=>input[view]!==undefined);
 const images=input.images===undefined?[]:input.images;
 if(!Array.isArray(images))throw new Error('images must be an array');
 if(named.length&&(images.length||input.views!==undefined))throw new Error('Use named views OR images and views, not both');
 if(named.some(view=>!meta.referenceViews?.includes(view)))throw new Error('Unsupported named view for '+meta.id+'; supported: '+(meta.referenceViews||[]).join(', '));
 if(input.views!==undefined&&!meta.viewMaskOrder)throw new Error('Legacy view mask is supported only by Hitem3D');
 const sources=named.length?named.map(view=>({view,source:input[view]})):images.map((source,i)=>({view:meta.viewMaskOrder&&typeof input.views==='string'?meta.viewMaskOrder.filter((_,j)=>input.views[j]==='1')[i]:undefined,source}));
 const views=named.length&&meta.viewMaskOrder?meta.viewMaskOrder.map(v=>named.includes(v)?'1':'0').join(''):input.views;
 const normalized={...input,images:sources.map(x=>x.source),views};
 for(const view of VIEW_ORDER)delete normalized[view];
 return {input:normalized,sources};
}
export function validateRemoteImage(meta,value){
 if(typeof value!=='string'||!value.length||/[\x00-\x1f\x7f]/.test(value))throw new Error('Invalid image source');
 const data=DATA.exec(value);
 if(data){
  if(!meta.inlineImageFormats?.includes(data[1]))throw new Error(meta.id+' does not accept this inline image format; use a supported image or HTTPS URL');
  if(data[2].length%4!==0||Buffer.byteLength(data[2],'base64')>MAX_BYTES)throw new Error('Invalid or oversized Base64 image');
  return value;
 }
 let url;try{url=new URL(value);}catch{throw new Error('Image must be an HTTPS URL or supported image data URI');}
 if(url.protocol!=='https:'||url.username||url.password)throw new Error('Image must use HTTPS without credentials');
 return value;
}
export function localImageMime(path){
 if(typeof path!=='string'||!isAbsolute(path)||/^[\\/]{2}|[\x00-\x1f\x7f]/.test(path))throw new Error('Provide an absolute local image path on the DSH Host (not a network or device path)');
 const mime=MIME[extname(path).toLowerCase()];
 if(!mime)throw new Error('Unsupported local image extension: '+extname(path));
 return mime;
}
function validSignature(bytes,mime){
 const s=(start,end)=>bytes.subarray(start,end).toString('ascii');
 return ({png:()=>bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpeg:()=>bytes[0]===255&&bytes[1]===216&&bytes[2]===255,webp:()=>s(0,4)==='RIFF'&&s(8,12)==='WEBP',bmp:()=>s(0,2)==='BM',tiff:()=>['49492a00','4d4d002a'].includes(bytes.subarray(0,4).toString('hex')),gif:()=>['GIF87a','GIF89a'].includes(s(0,6))})[mime]?.();
}
export async function readLocalImage(path,{signal}={}){
 const mime=localImageMime(path);signal?.throwIfAborted();
 const file=await open(path,constants.O_RDONLY|constants.O_NONBLOCK);
 try{
  const info=await file.stat();
  if(!info.isFile()||info.size<=0||info.size>MAX_BYTES)throw new Error('Image must be a nonempty regular file no larger than 30 MiB');
  const bytes=Buffer.alloc(info.size+1);let total=0;
  while(total<bytes.length){signal?.throwIfAborted();const {bytesRead}=await file.read(bytes,total,bytes.length-total,null);if(!bytesRead)break;total+=bytesRead;}
  if(total!==info.size)throw new Error('Image changed while reading; retry after checking the file');
  const data=bytes.subarray(0,total);
  if(!validSignature(data,mime))throw new Error('Image content does not match its extension: '+path);
  return 'data:image/'+mime+';base64,'+data.toString('base64');
 }finally{await file.close();}
}
// Dry planning never opens local files. The provider validates a tiny placeholder
// with the same MIME and count; submit substitutes real bytes before the POST.
export function planReferences(meta,input={}){
 const normalized=normalizeReferences(meta,input);
 const sources=normalized.sources.map(({view,source})=>{
  if(typeof source!=='string'||!source.length)throw new Error('Invalid image source');
  if(source.startsWith('https://')||source.startsWith('data:')){
   validateRemoteImage(meta,source);
   return {view,source,kind:source.startsWith('data:')?'inline':'url',placeholder:source};
  }
  if(!meta.inlineImageFormats?.length)throw new Error(meta.id+' requires accessible HTTPS image URLs; upload explicitly to your own storage first');
  const mime=localImageMime(source);
  if(!meta.inlineImageFormats.includes(mime))throw new Error(meta.id+' does not accept local '+mime+' images; convert to a supported format first');
  return {view,source,kind:'local',placeholder:'data:image/'+mime+';base64,AAAA'};
 });
 return {sources,input:{...normalized.input,images:sources.map(s=>s.placeholder)}};
}
export async function materializeReferences(plan,{signal}={}){
 const images=[];
 for(const s of plan.sources){signal?.throwIfAborted();images.push(s.kind==='local'?await readLocalImage(s.source,{signal}):s.source);}
 return {...plan.input,images};
}
