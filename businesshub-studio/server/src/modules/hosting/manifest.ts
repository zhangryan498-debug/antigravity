import { createHash } from "node:crypto";
import { render, type FrozenInput } from "./renderer.js";
import { fail } from "./jobQueue.js";

export function canonical(value:unknown):string {
  return JSON.stringify(value,(_,v)=>v && typeof v==="object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
}
export const sha256 = (s:string)=>createHash("sha256").update(s,"utf8").digest("hex");
export type Binding = {mediaRefId:string;sanitizedSha256:string;mimeType:string;ext:string;bytes:number};
export const imagePath = (b:Binding)=>"images/"+b.sanitizedSha256+"."+b.ext;
const compare = (a:string,b:string)=>a<b?-1:a>b?1:0;

export function buildManifest(input:FrozenInput,canonicalHost:string,bindings:Binding[]) {
  const rendererVersion = "1";
  const frozenInputJson = canonical(input);
  const frozenInputSha256 = sha256(frozenInputJson);
  const verifiedAssetBindings = bindings.map(({mediaRefId,sanitizedSha256,mimeType,ext})=>
    ({mediaRefId,sanitizedSha256,mimeType,ext})).sort((a,b)=>compare(a.mediaRefId,b.mediaRefId)||compare(a.sanitizedSha256,b.sanitizedSha256));
  const bundleKey = sha256(canonical({schemaVersion:1,rendererVersion,canonicalHost,frozenInputSha256,verifiedAssetBindings}));
  const files = render(input,bundleKey,canonicalHost).map(({path,mimeType,content})=>
    ({path,mimeType,bytes:Buffer.byteLength(content),sha256:sha256(content)}));
  // Verified objects are already measured and hashed by the validator. Count each served path once.
  for (const [path,b] of new Map(bindings.map(b=>[imagePath(b),b]))) {
    files.push({path,mimeType:b.mimeType,bytes:b.bytes,sha256:b.sanitizedSha256});
  }
  files.sort((a,b)=>compare(a.path,b.path));
  const total = files.reduce((n,f)=>n+f.bytes,0);
  if (total>100*1024*1024) fail("PAYLOAD_TOO_LARGE");
  const manifestJson = canonical({schemaVersion:1,bundleKey,rendererVersion,canonicalHost,files});
  return {rendererVersion,frozenInputJson,frozenInputSha256,bundleKey,files,total,manifestJson,contentManifestSha256:sha256(manifestJson)};
}
