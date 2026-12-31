const DB="lexia-private-case-vault",VERSION=1;
type EncryptedRow={caseId:string;iv:number[];cipher:ArrayBuffer;updatedAt:string;revision?:number};
let writeQueue:Promise<void>=Promise.resolve();
function openDb():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,VERSION);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains("keys"))r.result.createObjectStore("keys");if(!r.result.objectStoreNames.contains("records"))r.result.createObjectStore("records",{keyPath:"caseId"});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||new Error("No se pudo abrir IndexedDB."));r.onblocked=()=>reject(new Error("La bóveda está bloqueada por otra pestaña."));});}
function getRow(db:IDBDatabase,caseId:string):Promise<EncryptedRow|null>{return new Promise((resolve,reject)=>{const r=db.transaction("records","readonly").objectStore("records").get(caseId);r.onsuccess=()=>resolve((r.result as EncryptedRow)||null);r.onerror=()=>reject(r.error);});}
async function keyFor(db:IDBDatabase,allowCreate:boolean):Promise<CryptoKey>{
 const found=await new Promise<CryptoKey|undefined>((resolve,reject)=>{const r=db.transaction("keys","readonly").objectStore("keys").get("device");r.onsuccess=()=>resolve(r.result as CryptoKey|undefined);r.onerror=()=>reject(r.error);});
 if(found)return found;
 const count=await new Promise<number>((resolve,reject)=>{const r=db.transaction("records","readonly").objectStore("records").count();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 if(count>0)throw new Error("RECOVERY_REQUIRED: existen datos cifrados pero falta la clave local. No se sobrescribió ningún registro. Restaura una copia de seguridad.");
 if(!allowCreate)throw new Error("La bóveda no tiene una clave de cifrado disponible.");
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 try {
  await new Promise<void>((resolve,reject)=>{const tx=db.transaction("keys","readwrite");tx.objectStore("keys").add(key,"device");tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error("La clave ya fue inicializada en otra pestaña."));});
  return key;
 } catch {
  const winner=await new Promise<CryptoKey|undefined>((resolve,reject)=>{const r=db.transaction("keys","readonly").objectStore("keys").get("device");r.onsuccess=()=>resolve(r.result as CryptoKey|undefined);r.onerror=()=>reject(r.error);});
  if(winner)return winner;
  throw new Error("No se pudo inicializar de forma segura la clave local.");
 }
}
export async function savePrivateCaseRecord<T>(caseId:string,value:T,expectedRevision?:number|null):Promise<number>{
 if(!caseId.trim())throw new Error("ID de expediente inválido.");
 if(!globalThis.indexedDB||!globalThis.crypto?.subtle)throw new Error("El navegador no admite cifrado local.");
 const operation=async()=>{const db=await openDb();try{
  const key=await keyFor(db,true),iv=crypto.getRandomValues(new Uint8Array(12)),plain=new TextEncoder().encode(JSON.stringify(value)),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,plain);
  const revision=await new Promise<number>((resolve,reject)=>{
   const tx=db.transaction("records","readwrite"),store=tx.objectStore("records"),request=store.get(caseId);
   let nextRevision=0,conflict=false;
   request.onsuccess=()=>{
    const current=(request.result as EncryptedRow|undefined)?.revision ?? ((request.result as EncryptedRow|undefined)?0:null);
    if(expectedRevision!==undefined&&current!==expectedRevision){conflict=true;tx.abort();return;}
    nextRevision=(current??0)+1;
    store.put({caseId,iv:Array.from(iv),cipher,updatedAt:new Date().toISOString(),revision:nextRevision} satisfies EncryptedRow);
   };
   request.onerror=()=>{tx.abort();};
   tx.oncomplete=()=>resolve(nextRevision);
   tx.onerror=()=>reject(tx.error||new Error("No se pudo persistir la bóveda."));
   tx.onabort=()=>reject(conflict?new Error("VAULT_CONFLICT: este expediente fue modificado en otra pestaña. Recarga el expediente antes de volver a guardar."):tx.error||new Error("No se pudo persistir la bóveda."));
  });
  return revision;
 }finally{db.close();}};
 const result=writeQueue.then(operation,operation);writeQueue=result.then(()=>{},()=>{});return result;
}
export async function loadPrivateCaseRecordVersioned<T>(caseId:string):Promise<{value:T|null;revision:number|null}>{
 if(!globalThis.indexedDB||!globalThis.crypto?.subtle)throw new Error("El navegador no admite cifrado local.");
 const db=await openDb();try{const row=await getRow(db,caseId);if(!row)return {value:null,revision:null};const key=await keyFor(db,false);const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(row.iv)},key,row.cipher);return {value:JSON.parse(new TextDecoder().decode(plain)) as T,revision:row.revision??0};}catch(error){if(error instanceof Error&&error.message.startsWith("RECOVERY_REQUIRED:"))throw error;throw new Error("No se pudo descifrar el expediente. Se bloquearon las escrituras para evitar sobrescribir datos.");}finally{db.close();}
}
export async function loadPrivateCaseRecord<T>(caseId:string):Promise<T|null>{return (await loadPrivateCaseRecordVersioned<T>(caseId)).value;}
export async function resetPrivateCaseVaultForRecovery():Promise<void>{
 await writeQueue.catch(()=>{});
 const db=await openDb();
 try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(["keys","records"],"readwrite");tx.objectStore("keys").clear();tx.objectStore("records").clear();tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error("No se pudo preparar la restauración."));});}
 finally{db.close();}
}
async function backupKey(passphrase:string,salt:Uint8Array):Promise<CryptoKey>{if(passphrase.length<12)throw new Error("La contraseña de respaldo debe tener al menos 12 caracteres.");const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(passphrase),"PBKDF2",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"PBKDF2",salt:salt.buffer.slice(salt.byteOffset,salt.byteOffset+salt.byteLength) as ArrayBuffer,iterations:250000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);}
export async function exportPrivateCaseBackup<T>(caseId:string,value:T,passphrase:string):Promise<Blob>{
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await backupKey(passphrase,salt),plain=new TextEncoder().encode(JSON.stringify({caseId,value,exportedAt:new Date().toISOString()})),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,plain);
 return new Blob([JSON.stringify({format:"LEXIA-PRIVATE-CASE-BACKUP",version:1,salt:Array.from(salt),iv:Array.from(iv),cipher:Array.from(new Uint8Array(cipher))})],{type:"application/json"});
}
export async function importPrivateCaseBackup<T>(file:File,passphrase:string,expectedCaseId:string):Promise<T>{
 const payload=JSON.parse(await file.text());if(payload?.format!=="LEXIA-PRIVATE-CASE-BACKUP"||payload.version!==1)throw new Error("Formato de respaldo no reconocido.");
 const key=await backupKey(passphrase,new Uint8Array(payload.salt)),plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(payload.iv)},key,new Uint8Array(payload.cipher)),decoded=JSON.parse(new TextDecoder().decode(plain));
 if(decoded.caseId!==expectedCaseId)throw new Error("El respaldo pertenece a otro expediente. No se importó.");
 const value=decoded.value as T;await savePrivateCaseRecord(expectedCaseId,value);return value;
}
