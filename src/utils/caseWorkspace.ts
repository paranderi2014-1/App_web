import JSZip from "jszip";
export interface DocumentComparison { added: string[]; removed: string[]; unchanged: number; similarity: number; }
export function createStableLegacyCaseId(ownerId: string, recordId: string): string {
 const input=`${ownerId.trim()}::${recordId.trim()}`; let hash=2166136261;
 for(let i=0;i<input.length;i++){hash^=input.charCodeAt(i);hash=Math.imul(hash,16777619);}
 return `legacy-${(hash>>>0).toString(36)}`;
}
export async function hashDocumentText(text: string): Promise<string> { const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text)); return Array.from(new Uint8Array(digest)).map(v=>v.toString(16).padStart(2,"0")).join(""); }
export function compareDocumentText(before:string,after:string):DocumentComparison {
 const a=before.replace(/\r\n?/g,"\n").split("\n"),b=after.replace(/\r\n?/g,"\n").split("\n");
 let matches:Array<[number,number]>=[];
 if((a.length+1)*(b.length+1)<=1000000){
  const dp=Array.from({length:a.length+1},()=>new Uint32Array(b.length+1));
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)dp[i][j]=a[i]===b[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
  let i=0,j=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){if(a[i].trim())matches.push([i,j]);i++;j++;}else if(dp[i+1][j]>=dp[i][j+1])i++;else j++;}
 }else{
  const positions=new Map<string,number[]>(),cursor=new Map<string,number>();
  b.forEach((line,index)=>{if(line.trim()){const q=positions.get(line)||[];q.push(index);positions.set(line,q);}});
  let last=-1;
  for(let i=0;i<a.length;i++){
   const line=a[i];if(!line.trim())continue;
   const q=positions.get(line);if(!q)continue;
   let at=cursor.get(line)||0;
   while(at<q.length&&q[at]<=last)at++;
   if(at<q.length){const j=q[at];cursor.set(line,at+1);matches.push([i,j]);last=j;}
  }
 }
 const matchedA=new Set(matches.map(([i])=>i)),matchedB=new Set(matches.map(([,j])=>j));
 const removed=a.filter((line,i)=>line.trim()&&!matchedA.has(i)),added=b.filter((line,i)=>line.trim()&&!matchedB.has(i));
 const total=Math.max(1,a.filter(x=>x.trim()).length+b.filter(x=>x.trim()).length);
 return {added,removed,unchanged:matches.length,similarity:Math.round(200*matches.length/total)};
}
function textFromXml(xml:string):string { const d=new DOMParser().parseFromString(xml,"application/xml"); return Array.from(d.getElementsByTagNameNS("*","t")).map(n=>n.textContent||"").join(" "); }
async function officeText(file:File,kind:"docx"|"xlsx"|"pptx"):Promise<string>{
 const zip=await JSZip.loadAsync(await file.arrayBuffer());
 if(kind==="docx"){const x=await zip.file("word/document.xml")?.async("text");if(!x)throw new Error("DOCX inválido: falta document.xml.");return textFromXml(x);}
 if(kind==="pptx"){const names=Object.keys(zip.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)).sort();const out=[];for(const n of names){const x=await zip.file(n)?.async("text");if(x)out.push(textFromXml(x));}return out.join("\n");}
 const sharedXml=await zip.file("xl/sharedStrings.xml")?.async("text");const shared=sharedXml?Array.from(new DOMParser().parseFromString(sharedXml,"application/xml").getElementsByTagName("si")).map(si=>Array.from(si.getElementsByTagNameNS("*","t")).map(t=>t.textContent||"").join("")):[];
 const names=Object.keys(zip.files).filter(n=>/^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort();const out=[];
 for(const n of names){const x=await zip.file(n)?.async("text");if(!x)continue;const d=new DOMParser().parseFromString(x,"application/xml");out.push(Array.from(d.getElementsByTagName("row")).map(row=>Array.from(row.getElementsByTagName("c")).map(c=>{const v=c.getElementsByTagName("v")[0]?.textContent||"";return c.getAttribute("t")==="s"?(shared[Number(v)]||""):v;}).join(" | ")).join("\n"));}
 return out.join("\n\n");
}
async function pdfText(file:File):Promise<{text:string;warning:string}>{
 const bin=new TextDecoder("latin1").decode(await file.arrayBuffer());const out:string[]=[];const re=/stream\r?\n([\s\S]*?)\r?\nendstream/g;let m:RegExpExecArray|null;
 while((m=re.exec(bin))!==null){let stream=m[1];const dict=bin.slice(Math.max(0,m.index-500),m.index);
 if(/FlateDecode/.test(dict)&&typeof DecompressionStream!=="undefined"){try{const raw=Uint8Array.from(stream,c=>c.charCodeAt(0));const buf=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer();stream=new TextDecoder("latin1").decode(buf);}catch{continue;}}
 if(!/BT[\s\S]*ET/.test(stream))continue;const ts=stream.match(/\((?:\\.|[^\\)])*\)\s*Tj/g)||[];
 for(const t of ts)out.push(t.slice(1,t.lastIndexOf(")")).replace(/\\([()\\])/g,"$1").replace(/\\n/g,"\n"));
 }
 const text=out.join("\n").trim();return {text,warning:text?"PDF local heurístico; puede omitir fuentes/CMaps, tablas y columnas. Los PDF escaneados requieren OCR local.":"No se extrajo texto: puede ser PDF escaneado o codificado. No se transmitió el archivo."};
}
/** Browser-only extraction; does not call a server, network endpoint or cloud AI. */
export async function extractDocumentLocally(file:File):Promise<{text:string;format:string;warning?:string}>{
 if(file.size>25_000_000)throw new Error("El archivo supera 25 MB.");
 const n=file.name.toLowerCase();
 if(n.endsWith(".pdf")){const r=await pdfText(file);return {...r,format:"PDF local"};}
 if(n.endsWith(".docx"))return {text:await officeText(file,"docx"),format:"DOCX local"};
 if(n.endsWith(".xlsx"))return {text:await officeText(file,"xlsx"),format:"XLSX local"};
 if(n.endsWith(".pptx"))return {text:await officeText(file,"pptx"),format:"PPTX local"};
 if(n.endsWith(".txt")||n.endsWith(".csv"))return {text:await file.text(),format:n.endsWith(".csv")?"CSV local":"TXT local"};
 throw new Error("Formato local no admitido.");
}
