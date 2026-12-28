import fs from "node:fs";
import path from "node:path";
type LegalArticle={number:string;text:string};
type LegalDocument={id:string;kind:string;citation:string;title:string;officialSourceUrl:string;verificationStatus:string;versionStatus?:string;text?:string;articles?:LegalArticle[];amendedArticles?:string[];repealedArticles?:string[];relatedArticles?:string[];textQuality?:string;citationWarning?:string;[key:string]:unknown};
type LegalLibraryData={coverageStatus:string;coverageNote:string;verificationPolicy:string;baseTextRole?:string;versionHandlingNote?:string;documents:LegalDocument[];amendments:LegalDocument[];cases:LegalDocument[]};
const DATA_PATH=path.resolve(process.cwd(),"data/legal/paraguay-cpc-1337-1988.json");
let cachedData:LegalLibraryData|null=null;
function loadData():LegalLibraryData{
 if(cachedData)return cachedData;
 const parsed=JSON.parse(fs.readFileSync(DATA_PATH,"utf8")) as LegalLibraryData;
 if(parsed.coverageStatus!=="PARTIAL"||!Array.isArray(parsed.documents)||!Array.isArray(parsed.amendments)||!Array.isArray(parsed.cases)){
  throw new Error("La biblioteca piloto requiere estructura PARTIAL y versiones separadas; no se admite consolidación implícita.");
 }
 cachedData=parsed;return cachedData;
}
function normalize(value:string):string{return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();}
export function getLegalLibraryDocument(id:string):LegalDocument|null{const d=loadData();return [...d.documents,...d.amendments,...d.cases].find(x=>x.id===id)??null;}
export function searchLegalLibrary(query:string,limit=20){
 const d=loadData(),clean=query.trim(),q=normalize(clean),terms=q.split(/[^a-z0-9]+/).filter(x=>x.length>2);
 const n=q.match(/\bart(?:iculo)?\.?\s*(\d{1,4})\b/)?.[1],base=d.documents.find(x=>x.id==="py-law-1337-1988");
 const hits:Array<Record<string,unknown>>=[];
 if(base&&n){
  const a=(base.articles??[]).find(x=>x.number===n);
  if(a)hits.push({id:`${base.id}-art-${n}`,kind:"article",citation:`${base.citation}, art. ${n} (texto base)`,title:`Artículo ${n} — Código Procesal Civil`,articleNumber:n,text:a.text,sourceUrl:base.officialSourceUrl,verificationStatus:base.verificationStatus,versionStatus:base.versionStatus,score:100});
  for(const m of d.amendments)if((m.amendedArticles??[]).includes(n)||(m.repealedArticles??[]).includes(n)||(m.relatedArticles??[]).includes(n))hits.push({id:m.id,kind:m.kind,citation:m.citation,title:m.title,amendedArticles:m.amendedArticles,repealedArticles:m.repealedArticles,relatedArticles:m.relatedArticles,text:m.text,sourceUrl:m.officialSourceUrl,verificationStatus:m.verificationStatus,versionStatus:m.versionStatus,citationWarning:m.citationWarning,score:m.kind==="repeal"?110:95});
 }else{
  if(base&&(q.includes("1337")||q.includes("codigo procesal civil")))hits.push({id:base.id,kind:"document",citation:base.citation,title:base.title,articleCount:base.articleCount,sourceUrl:base.officialSourceUrl,verificationStatus:base.verificationStatus,versionStatus:base.versionStatus,summary:"Texto base reproducido desde fuente gubernamental secundaria; no constituye texto consolidado ni certificación de vigencia.",score:90});
  if(base)for(const a of base.articles??[]){const h=normalize(a.text),s=terms.reduce((v,t)=>v+(h.includes(t)?1:0),0);if(s>0&&s>=Math.max(1,Math.ceil(terms.length*.35)))hits.push({id:`${base.id}-art-${a.number}`,kind:"article",citation:`${base.citation}, art. ${a.number} (texto base)`,title:`Artículo ${a.number} — Código Procesal Civil`,articleNumber:a.number,text:a.text.slice(0,6000),sourceUrl:base.officialSourceUrl,verificationStatus:base.verificationStatus,versionStatus:base.versionStatus,score:s});}
  for(const m of d.amendments){const h=normalize(`${m.title} ${m.text??""}`),s=terms.reduce((v,t)=>v+(h.includes(t)?1:0),0);if(s>0)hits.push({id:m.id,kind:m.kind,citation:m.citation,title:m.title,amendedArticles:m.amendedArticles,repealedArticles:m.repealedArticles,text:m.text,sourceUrl:m.officialSourceUrl,verificationStatus:m.verificationStatus,versionStatus:m.versionStatus,citationWarning:m.citationWarning,score:s+2});}
  for(const c of d.cases){const h=normalize(`${c.title} ${c.text??""}`),s=terms.reduce((v,t)=>v+(h.includes(t)?1:0),0);if(s>0)hits.push({id:c.id,kind:"case_law",citation:c.title,title:c.title,date:c.date,court:c.court,text:(c.text??"").slice(0,6000),sourceUrl:c.officialSourceUrl,verificationStatus:c.verificationStatus,textQuality:c.textQuality,citationWarning:c.citationWarning,score:s});}
 }
 hits.sort((a,b)=>Number(b.score)-Number(a.score));
 return{query:clean,coverageStatus:"PARTIAL",coverageNote:d.coverageNote,verificationPolicy:d.verificationPolicy,baseTextRole:d.baseTextRole??"ORIGINAL_TEXT_NOT_CONSOLIDATED",amendmentsStoredSeparately:true,consolidatedTextAvailable:false,versionHandlingNote:d.versionHandlingNote??"Texto base y modificatorias se mantienen separados; no se ofrece texto consolidado.",hitCount:hits.length,hits:hits.slice(0,Math.max(1,Math.min(limit,25)))};
}
