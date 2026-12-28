import { fetchOfficialSource } from "./legalConnectors.ts";
export interface JurisprudenceCandidate {
 chamber:string; agreementAndSentence:string; decisionDate:string; caseNumber?:string; ratio:string; officialUrl:string;
}
export interface VerifiedJurisprudenceRecord extends JurisprudenceCandidate {
 verificationStatus:"verified_official"|"no_comprobada";
 evidenceLevel:"full_html_text"|"unavailable";
 checkedAt:string;
 matchedIdentifiers:string[];
}
function normalize(value:string){return value.normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();}
export async function verifyJurisprudenceRecord(candidate:JurisprudenceCandidate):Promise<VerifiedJurisprudenceRecord>{
 const checkedAt=new Date().toISOString();
 let url:URL;
 try{url=new URL(candidate.officialUrl);}catch{return {...candidate,verificationStatus:"no_comprobada",evidenceLevel:"unavailable",checkedAt,matchedIdentifiers:[]};}
 const officialHost=url.hostname==="csj.gov.py"||url.hostname.endsWith(".csj.gov.py");
 if(url.protocol!=="https:"||!officialHost||!url.pathname.toLowerCase().includes("jurisprudencia")){
  return {...candidate,verificationStatus:"no_comprobada",evidenceLevel:"unavailable",checkedAt,matchedIdentifiers:[]};
 }
 const result=await fetchOfficialSource(url.toString(),{sourceId:"csj_jurisprudencia",forceRefresh:true,timeoutMs:6000});
 const evidence=normalize([result.title||"",result.excerpt||""].join(" "));
 const identifiers=[candidate.agreementAndSentence,candidate.decisionDate,...(candidate.caseNumber?[candidate.caseNumber]:[])];
 const matchedIdentifiers=identifiers.filter(value=>{const n=normalize(value);return n.length>=4&&evidence.includes(n);});
 const verified=result.reachable&&result.evidenceLevel==="full_html_text"&&matchedIdentifiers.length>=2;
 return {
  ...candidate,
  verificationStatus:verified?"verified_official":"no_comprobada",
  evidenceLevel:result.evidenceLevel==="full_html_text"?"full_html_text":"unavailable",
  checkedAt,
  matchedIdentifiers,
 };
}
