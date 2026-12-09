import type { UploadedImage, UploadRequest, SignedUpload } from "./cloud-storage";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, writeFileSync, renameSync, readFileSync, rmSync } from "node:fs";
import { join, resolve, basename } from "node:path";
import { randomUUID } from "node:crypto";
import { AppError, normalizeFields, validateImage, captureSchema, fieldsSchema, MAX_NOTE_LENGTH } from "./validation";
import { cosine } from "./embeddings";
import { emptyFields, LOCAL_OWNER, type Recommendation, type Fields, type Candidate } from "./types";

type Stored = Recommendation & { image_file: string | null; mime_type: "image/png" | "image/jpeg" | null; lease: {token:string;expires:number} | null; deleted:boolean };
export type CaptureInput = { capture_id:string; note?:string; fields?:Fields; image?:{data:Buffer;mimeType:string;filename:string}; is_sample?:boolean; uploaded_image?:UploadedImage };
type Awaitable<T> = T | Promise<T>;
// What the API routes need from a library. The local store answers at once; the Supabase store answers over the network.
export interface Store {
  list():Awaitable<Recommendation[]>;
  get(id:string):Awaitable<Recommendation>;
  create(input:CaptureInput):Awaitable<Recommendation>;
  update(id:string,revision:number,input:Fields,candidateIndex?:number):Awaitable<Recommendation>;
  delete(id:string):Awaitable<void>;
  source(id:string):Awaitable<{data:Buffer;mimeType:"image/png"|"image/jpeg"}>;
  prepareUpload?(input:UploadRequest):Promise<SignedUpload>;
  sourceStream?(id:string):Promise<{body:ReadableStream<Uint8Array>;mimeType:"image/png"|"image/jpeg"}>;
  beginProcess(id:string,revision:number):Awaitable<{record:Recommendation;token:string}>;
  finishProcess(id:string,revision:number,token:string,candidates:Candidate[]):Awaitable<Recommendation>;
  failProcess(id:string,revision:number,token:string,message:string):Awaitable<void>;
  // Vectors let search compare by meaning. They are a cache: each is kept with a fingerprint of the text it was made from.
  vectorHashes():Awaitable<Map<string,string>>;
  saveVectors(items:VectorInput[]):Awaitable<void>;
  // Cosine similarity between the query vector and each of this owner's records that has a vector.
  similarities(query:Float32Array):Awaitable<Map<string,number>>;
}
export type VectorInput={id:string;hash:string;vector:Float32Array};
export const LEASE_MS=55000;
// Checks a new capture and returns the note and details as they will be stored.
export function prepareCapture(input:CaptureInput):{note:string|null;fields:Fields} {
  captureSchema.parse({capture_id:input.capture_id,note:input.note,fields:input.fields});
  const note=input.note?.trim()||null;
  if(!note&&!input.image&&!input.uploaded_image)throw new AppError("SOURCE_REQUIRED","Add a note or a screenshot first.");
  if(note&&note.length>MAX_NOTE_LENGTH)throw new AppError("NOTE_TOO_LONG","Keep the note under 12,000 characters.");
  const fields=normalizeFields(input.fields||emptyFields());
  if(input.fields&&!fields.item)throw new AppError("ITEM_REQUIRED","Add the place name to save these details.");
  return {note,fields};
}
// Checks details a person typed or confirmed.
export function confirmedFields(input:Fields):Fields {
  const fields=normalizeFields(fieldsSchema.parse(input));
  if(!fields.item)throw new AppError("ITEM_REQUIRED","Add the place name to save these details.");
  return fields;
}
// Keep unselected positive suggestions durable after confirming the primary recommendation.
export function remainingCandidates(record: Pick<Recommendation,"candidates"|"method">, selected?:number):Candidate[] {
  if(selected!==undefined&&(!Number.isInteger(selected)||selected<0||selected>=record.candidates.length||record.method==="manual"))throw new AppError("INVALID_CANDIDATE","This suggestion changed. Reload the record and choose it again.",409,true);
  return record.candidates.filter((candidate,index)=>index!==selected&&candidate.positive&&!!candidate.fields.item);
}
// One clear, positive recommendation is saved as it is. Anything else waits for a person to review it.
export function settle(candidates:Candidate[]):Pick<Recommendation,"fields"|"candidates"|"status"|"index_status"|"method"> {
  const one=candidates.length===1&&candidates[0].positive&&!!candidates[0].fields.item;
  return {fields:one?normalizeFields(candidates[0].fields):emptyFields(),candidates:one?[]:candidates,status:one?"ready":"needs_review",index_status:one?"ready":"not_eligible",method:"ai"};
}
export class LocalStore implements Store {
  private db: DatabaseSync;
  private sources: string;
  // Every read and write below is limited to this owner's rows.
  private owner=LOCAL_OWNER;
  constructor(public directory: string) {
    mkdirSync(directory,{recursive:true,mode:0o700});
    this.sources=join(directory,"sources"); mkdirSync(this.sources,{recursive:true,mode:0o700});
    this.db=new DatabaseSync(join(directory,"pipkeep.sqlite"));
    this.db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000");
    const table="recommendations (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,capture_id TEXT NOT NULL,body TEXT NOT NULL,UNIQUE(owner_id,capture_id))";
    const columns=this.db.prepare("PRAGMA table_info(recommendations)").all() as {name:string}[];
    // A library created before owners existed is rebuilt once, keeping its order.
    if(columns.length&&!columns.some(c=>c.name==="owner_id"))this.transaction(()=>this.db.exec(`ALTER TABLE recommendations RENAME TO recommendations_v1; CREATE TABLE ${table}; INSERT INTO recommendations(id,owner_id,capture_id,body) SELECT id,'${LOCAL_OWNER}',capture_id,body FROM recommendations_v1 ORDER BY rowid; DROP TABLE recommendations_v1`));
    else this.db.exec(`CREATE TABLE IF NOT EXISTS ${table}`);
    this.db.exec("CREATE TABLE IF NOT EXISTS embeddings (owner_id TEXT NOT NULL,id TEXT NOT NULL,hash TEXT NOT NULL,vector BLOB NOT NULL,PRIMARY KEY(owner_id,id))");
    this.cleanupDeleted();
  }
  close(){this.db.close();}
  // The same library, seen as another owner.
  forOwner(owner:string):LocalStore {
    const scoped=Object.create(this) as LocalStore;scoped.owner=owner;return scoped;
  }
  private raw(id:string):Stored | null {
    const row=this.db.prepare("SELECT body FROM recommendations WHERE id=? AND owner_id=?").get(id,this.owner) as {body:string}|undefined;
    return row?JSON.parse(row.body):null;
  }
  private write(record:Stored){this.db.prepare("UPDATE recommendations SET body=? WHERE id=? AND owner_id=?").run(JSON.stringify(record),record.id,this.owner);}
  private public(record:Stored):Recommendation {
    const {image_file,mime_type,lease,deleted,...result}=record; void image_file;void mime_type;void lease;void deleted;
    return result;
  }
  private transaction<T>(fn:()=>T):T {
    this.db.exec("BEGIN IMMEDIATE");
    try {const result=fn();this.db.exec("COMMIT");return result;} catch(error){this.db.exec("ROLLBACK");throw error;}
  }
  list():Recommendation[] {
    return (this.db.prepare("SELECT body FROM recommendations WHERE owner_id=? ORDER BY rowid DESC").all(this.owner) as {body:string}[]).map(r=>JSON.parse(r.body) as Stored).filter(r=>!r.deleted).map(r=>this.public(r));
  }
  get(id:string):Recommendation {
    const r=this.raw(id);if(!r||r.deleted)throw new AppError("NOT_FOUND","This recommendation could not be found.",404);return this.public(r);
  }
  create(input:CaptureInput):Recommendation {
    if(input.uploaded_image)throw new AppError("CLOUD_UPLOAD_UNAVAILABLE","Upload the original file directly in local mode.",400);
    const {note,fields}=prepareCapture(input);
    const mime=input.image?validateImage(input.image.data,input.image.mimeType):null;
    return this.transaction(()=>{
      const existing=this.db.prepare("SELECT body FROM recommendations WHERE capture_id=? AND owner_id=?").get(input.capture_id,this.owner) as {body:string}|undefined;
      if(existing){const r=JSON.parse(existing.body) as Stored;if(r.deleted)throw new AppError("CAPTURE_DELETED","This capture was deleted. Start a new capture.",409);return this.public(r);}
      const id=randomUUID(), now=new Date().toISOString(), imageFile=mime?id+(mime==="image/png"?".png":".jpg"):null;
      if(input.image&&imageFile){const path=join(this.sources,imageFile);writeFileSync(path+".tmp",input.image.data,{mode:0o600});renameSync(path+".tmp",path);}
      const r:Stored={id,capture_id:input.capture_id,revision:1,status:fields.item?"ready":"needs_review",index_status:fields.item?"ready":"not_eligible",fields,source:{kind:input.image?"image":"note",original_note:note,image_url:imageFile?`/api/recommendations/${id}/source`:null,filename:input.image?basename(input.image.filename).slice(0,200):null},created_at:now,updated_at:now,method:fields.item?"manual":null,error:null,candidates:[],is_sample:!!input.is_sample,image_file:imageFile,mime_type:mime,lease:null,deleted:false};
      try{this.db.prepare("INSERT INTO recommendations(id,owner_id,capture_id,body) VALUES(?,?,?,?)").run(id,this.owner,input.capture_id,JSON.stringify(r));}
      catch(error){if(imageFile)rmSync(join(this.sources,imageFile),{force:true});throw error;}
      return this.public(r);
    });
  }
  update(id:string,revision:number,input:Fields,candidateIndex?:number):Recommendation {
    const fields=confirmedFields(input);
    return this.transaction(()=>{
      const r=this.requireRevision(id,revision);r.candidates=remainingCandidates(r,candidateIndex);r.fields=fields;r.revision++;r.status="ready";r.index_status="ready";r.method="manual";r.error=null;r.lease=null;r.updated_at=new Date().toISOString();this.write(r);return this.public(r);
    });
  }
  private requireRevision(id:string,revision:number):Stored {
    const r=this.raw(id);if(!r||r.deleted)throw new AppError("NOT_FOUND","This recommendation could not be found.",404);
    if(r.revision!==revision)throw new AppError("STALE_REVISION","This recommendation changed. Reopen it and try again.",409,true);return r;
  }
  delete(id:string):void {
    this.transaction(()=>{const r=this.raw(id);if(!r)return;r.deleted=true;r.revision++;r.lease=null;this.write(r);});
    const r=this.raw(id);if(!r)return;
    try{if(r.image_file)rmSync(join(this.sources,r.image_file),{force:true});this.db.prepare("DELETE FROM embeddings WHERE id=? AND owner_id=?").run(id,this.owner);this.db.prepare("DELETE FROM recommendations WHERE id=? AND owner_id=?").run(id,this.owner);}
    catch{throw new AppError("DELETE_INCOMPLETE","Hidden from your library. Retry deletion to finish removing the source.",503,true);}
  }
  private cleanupDeleted(){for(const row of this.db.prepare("SELECT id,owner_id,body FROM recommendations").all() as {id:string;owner_id:string;body:string}[])if((JSON.parse(row.body) as Stored).deleted){try{this.forOwner(row.owner_id).delete(row.id);}catch{/* Keep the tombstone for an explicit retry. */}}}
  source(id:string):{data:Buffer;mimeType:"image/png"|"image/jpeg"} {
    const r=this.raw(id);if(!r||r.deleted||!r.image_file||!r.mime_type)throw new AppError("NOT_FOUND","The original screenshot could not be found.",404);
    try{return {data:readFileSync(join(this.sources,r.image_file)),mimeType:r.mime_type};}catch{throw new AppError("SOURCE_MISSING","The original screenshot is missing from local storage.",404);}
  }
  beginProcess(id:string,revision:number):{record:Recommendation;token:string} {
    return this.transaction(()=>{
      const r=this.requireRevision(id,revision);
      if(r.method==="manual")throw new AppError("MANUAL_FIELDS_PRESERVED","Manual details are already saved. They will not be overwritten by extraction.",409);
      if(r.lease&&r.lease.expires>Date.now())throw new AppError("BUSY","This source is already being processed.",409,true);
      const token=randomUUID();r.lease={token,expires:Date.now()+LEASE_MS};r.status="processing";r.revision++;r.error=null;r.updated_at=new Date().toISOString();this.write(r);return {record:this.public(r),token};
    });
  }
  finishProcess(id:string,revision:number,token:string,candidates:Candidate[]):Recommendation {
    return this.transaction(()=>{
      const r=this.requireRevision(id,revision);this.checkLease(r,token);
      Object.assign(r,settle(candidates));r.revision++;r.lease=null;r.error=null;r.updated_at=new Date().toISOString();this.write(r);return this.public(r);
    });
  }
  failProcess(id:string,revision:number,token:string,message:string):void {
    this.transaction(()=>{const r=this.raw(id);if(!r||r.deleted||r.revision!==revision||r.lease?.token!==token)return;r.status="failed";r.error=message;r.lease=null;r.revision++;r.updated_at=new Date().toISOString();this.write(r);});
  }
  vectorHashes():Map<string,string> {
    return new Map((this.db.prepare("SELECT id,hash FROM embeddings WHERE owner_id=?").all(this.owner) as {id:string;hash:string}[]).map(r=>[r.id,r.hash]));
  }
  saveVectors(items:VectorInput[]):void {
    this.transaction(()=>{for(const item of items){
      const r=this.raw(item.id);if(!r||r.deleted)continue;
      this.db.prepare("INSERT OR REPLACE INTO embeddings(owner_id,id,hash,vector) VALUES(?,?,?,?)").run(this.owner,item.id,item.hash,new Uint8Array(item.vector.buffer,item.vector.byteOffset,item.vector.byteLength));
    }});
  }
  similarities(query:Float32Array):Map<string,number> {
    const rows=this.db.prepare("SELECT id,vector FROM embeddings WHERE owner_id=?").all(this.owner) as {id:string;vector:Uint8Array}[];
    return new Map(rows.map(r=>[r.id,cosine(query,new Float32Array(r.vector.slice().buffer))]));
  }
  private checkLease(r:Stored,token:string){if(!r.lease||r.lease.token!==token||r.lease.expires<Date.now())throw new AppError("STALE_PROCESS","This extraction expired. Reopen the record and retry.",409,true);}
}

const stores=new Map<string,LocalStore>();
export function getStore(owner:string):Store {
  const dir=resolve(/* turbopackIgnore: true */ process.env.PIPKEEP_DATA_DIR||".data");
  if(!stores.has(dir))stores.set(dir,new LocalStore(dir));return stores.get(dir)!.forOwner(owner);
}
