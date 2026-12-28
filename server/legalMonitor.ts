import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { OFFICIAL_PARAGUAY_SOURCE_CATALOG } from "./legalSources.ts";
import { fetchOfficialSource } from "./legalConnectors.ts";
export interface LegalMonitorEvent {id:string;ownerHash:string;sourceId:string;label:string;url:string;previousHash?:string;currentHash?:string;detectedAt:string;status:"pending_review"|"reviewed"|"dismissed";reviewNote?:string;reviewedAt?:string;}
interface MonitorState{events:LegalMonitorEvent[];lastRunAt?:string;}
const filePath=path.resolve(process.env.LEGAL_MONITOR_STORE_PATH||path.join(process.cwd(),"data/legal/runtime/legal-monitor-review.json"));
const ownerHash=(uid:string)=>crypto.createHash("sha256").update(uid).digest("hex").slice(0,20);
function read():MonitorState{try{if(fs.existsSync(filePath)){const x=JSON.parse(fs.readFileSync(filePath,"utf8"));return{events:Array.isArray(x.events)?x.events:[],lastRunAt:x.lastRunAt};}}catch{}return{events:[]};}
function write(state:MonitorState){fs.mkdirSync(path.dirname(filePath),{recursive:true});const tmp=filePath+"."+process.pid+".tmp";fs.writeFileSync(tmp,JSON.stringify(state,null,2),"utf8");fs.renameSync(tmp,filePath);}
export function listLegalMonitorEvents(uid:string){return read().events.filter(e=>e.ownerHash===ownerHash(uid)).sort((a,b)=>b.detectedAt.localeCompare(a.detectedAt)).slice(0,100).map(({ownerHash:_owner,...safe})=>safe);}
export async function runLegalMonitor(uid:string){
 const state=read(),owner=ownerHash(uid),now=new Date().toISOString();
 const sources=OFFICIAL_PARAGUAY_SOURCE_CATALOG.filter(s=>["bacn","gaceta_oficial","csj_legislacion","csj_jurisprudencia","pj","csj_gestion"].includes(s.id));
 const results=await Promise.all(sources.map(async source=>({source,result:await fetchOfficialSource(source.url,{sourceId:source.id,forceRefresh:true,timeoutMs:5000})})));
 const detected:LegalMonitorEvent[]=[];
 for(const {source,result} of results){if(result.changedSinceCache&&result.contentHash&&!state.events.some(e=>e.ownerHash===owner&&e.sourceId===source.id&&e.currentHash===result.contentHash)){const event:LegalMonitorEvent={id:"lm_"+crypto.randomBytes(8).toString("hex"),ownerHash:owner,sourceId:source.id,label:source.label,url:result.finalUrl,previousHash:result.previousContentHash,currentHash:result.contentHash,detectedAt:now,status:"pending_review"};state.events.push(event);detected.push(event);}}
 state.events=state.events.slice(-1000);state.lastRunAt=now;write(state);
 return{events:listLegalMonitorEvents(uid),detectedCount:detected.length,checkedCount:results.length,failedCount:results.filter(x=>!x.result.reachable).length,lastRunAt:now};
}
export function reviewLegalMonitorEvent(uid:string,id:string,decision:"reviewed"|"dismissed",note:string){
 const state=read(),event=state.events.find(e=>e.id===id&&e.ownerHash===ownerHash(uid));if(!event)return null;
 event.status=decision;event.reviewNote=note.slice(0,2000);event.reviewedAt=new Date().toISOString();write(state);
 const {ownerHash:_owner,...safe}=event;return safe;
}
