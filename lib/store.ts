import { DatabaseSync } from "node:sqlite";
import { mkdirSync, writeFileSync, renameSync, readFileSync, rmSync } from "node:fs";
import { join, resolve, basename } from "node:path";
import { randomUUID } from "node:crypto";
import { AppError, normalizeFields, validateImage, captureSchema, fieldsSchema, MAX_NOTE_LENGTH } from "./validation";
import { emptyFields, type Recommendation, type Fields, type Candidate } from "./types";

type Stored = Recommendation & { image_file: string | null; mime_type: "image/png" | "image/jpeg" | null; lease: {token:string;expires:number} | null; deleted:boolean };
export type CaptureInput = { capture_id:string; note?:string; fields?:Fields; image?:{data:Buffer;mimeType:string;filename:string}; is_sample?:boolean };
export class LocalStore {
  private db: DatabaseSync;
  private sources: string;
  constructor(public directory: string) {
    mkdirSync(directory,{recursive:true,mode:0o700});
    this.sources=join(directory,"sources"); mkdirSync(this.sources,{recursive:true,mode:0o700});
    this.db=new DatabaseSync(join(directory,"pipkeep.sqlite"));
    this.db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS recommendations (id TEXT PRIMARY KEY,capture_id TEXT UNIQUE NOT NULL,body TEXT NOT NULL)");
    this.cleanupDeleted();
  }
  close(){this.db.close();}
  private raw(id:string):Stored | null {
    const row=this.db.prepare("SELECT body FROM recommendations WHERE id=?").get(id) as {body:string}|undefined;
    return row?JSON.parse(row.body):null;
  }
  private write(record:Stored){this.db.prepare("UPDATE recommendations SET body=? WHERE id=?").run(JSON.stringify(record),record.id);}
  private public(record:Stored):Recommendation {
    const {image_file,mime_type,lease,deleted,...result}=record; void image_file;void mime_type;void lease;void deleted;
    return result;
  }
  private transaction<T>(fn:()=>T):T {
    this.db.exec("BEGIN IMMEDIATE");
    try {const result=fn();this.db.exec("COMMIT");return result;} catch(error){this.db.exec("ROLLBACK");throw error;}
  }
  list():Recommendation[] {
    return (this.db.prepare("SELECT body FROM recommendations ORDER BY rowid DESC").all() as {body:string}[]).map(r=>JSON.parse(r.body) as Stored).filter(r=>!r.deleted).map(r=>this.public(r));
  }
  get(id:string):Recommendation {
    const r=this.raw(id);if(!r||r.deleted)throw new AppError("NOT_FOUND","This recommendation could not be found.",404);return this.public(r);
  }
  create(input:CaptureInput):Recommendation {
    captureSchema.parse({capture_id:input.capture_id,note:input.note,fields:input.fields});
    const note=input.note?.trim()||null;
    if(!note&&!input.image)throw new AppError("SOURCE_REQUIRED","Add a note or a screenshot first.");
    if(note&&note.length>MAX_NOTE_LENGTH)throw new AppError("NOTE_TOO_LONG","Keep the note under 12,000 characters.");
    const mime=input.image?validateImage(input.image.data,input.image.mimeType):null;
    const fields=normalizeFields(input.fields||emptyFields());
    if(input.fields&&!fields.item)throw new AppError("ITEM_REQUIRED","Add the place name to save these details.");
    return this.transaction(()=>{
      const existing=this.db.prepare("SELECT body FROM recommendations WHERE capture_id=?").get(input.capture_id) as {body:string}|undefined;
      if(existing){const r=JSON.parse(existing.body) as Stored;if(r.deleted)throw new AppError("CAPTURE_DELETED","This capture was deleted. Start a new capture.",409);return this.public(r);}
      const id=randomUUID(), now=new Date().toISOString(), imageFile=mime?id+(mime==="image/png"?".png":".jpg"):null;
      if(input.image&&imageFile){const path=join(this.sources,imageFile);writeFileSync(path+".tmp",input.image.data,{mode:0o600});renameSync(path+".tmp",path);}
      const r:Stored={id,capture_id:input.capture_id,revision:1,status:fields.item?"ready":"needs_review",index_status:fields.item?"ready":"not_eligible",fields,source:{kind:input.image?"image":"note",original_note:note,image_url:imageFile?`/api/recommendations/${id}/source`:null,filename:input.image?basename(input.image.filename).slice(0,200):null},created_at:now,updated_at:now,method:fields.item?"manual":null,error:null,candidates:[],is_sample:!!input.is_sample,image_file:imageFile,mime_type:mime,lease:null,deleted:false};
      try{this.db.prepare("INSERT INTO recommendations(id,capture_id,body) VALUES(?,?,?)").run(id,input.capture_id,JSON.stringify(r));}
      catch(error){if(imageFile)rmSync(join(this.sources,imageFile),{force:true});throw error;}
      return this.public(r);
    });
  }
  update(id:string,revision:number,input:Fields):Recommendation {
    const fields=normalizeFields(fieldsSchema.parse(input));
    if(!fields.item)throw new AppError("ITEM_REQUIRED","Add the place name to save these details.");
    return this.transaction(()=>{
      const r=this.requireRevision(id,revision);r.fields=fields;r.revision++;r.status="ready";r.index_status="ready";r.method="manual";r.candidates=[];r.error=null;r.lease=null;r.updated_at=new Date().toISOString();this.write(r);return this.public(r);
    });
  }
  private requireRevision(id:string,revision:number):Stored {
    const r=this.raw(id);if(!r||r.deleted)throw new AppError("NOT_FOUND","This recommendation could not be found.",404);
    if(r.revision!==revision)throw new AppError("STALE_REVISION","This recommendation changed. Reopen it and try again.",409,true);return r;
  }
  delete(id:string):void {
    this.transaction(()=>{const r=this.raw(id);if(!r)return;r.deleted=true;r.revision++;r.lease=null;this.write(r);});
    const r=this.raw(id);if(!r)return;
    try{if(r.image_file)rmSync(join(this.sources,r.image_file),{force:true});this.db.prepare("DELETE FROM recommendations WHERE id=?").run(id);}
    catch{throw new AppError("DELETE_INCOMPLETE","Hidden from your library. Retry deletion to finish removing the source.",503,true);}
  }
  private cleanupDeleted(){for(const row of this.db.prepare("SELECT id,body FROM recommendations").all() as {id:string;body:string}[])if((JSON.parse(row.body) as Stored).deleted){try{this.delete(row.id);}catch{/* Keep the tombstone for an explicit retry. */}}}
  source(id:string):{data:Buffer;mimeType:"image/png"|"image/jpeg"} {
    const r=this.raw(id);if(!r||r.deleted||!r.image_file||!r.mime_type)throw new AppError("NOT_FOUND","The original screenshot could not be found.",404);
    try{return {data:readFileSync(join(this.sources,r.image_file)),mimeType:r.mime_type};}catch{throw new AppError("SOURCE_MISSING","The original screenshot is missing from local storage.",404);}
  }
  beginProcess(id:string,revision:number):{record:Recommendation;token:string} {
    return this.transaction(()=>{
      const r=this.requireRevision(id,revision);
      if(r.method==="manual")throw new AppError("MANUAL_FIELDS_PRESERVED","Manual details are already saved. They will not be overwritten by extraction.",409);
      if(r.lease&&r.lease.expires>Date.now())throw new AppError("BUSY","This source is already being processed.",409,true);
      const token=randomUUID();r.lease={token,expires:Date.now()+55000};r.status="processing";r.revision++;r.error=null;r.updated_at=new Date().toISOString();this.write(r);return {record:this.public(r),token};
    });
  }
  finishProcess(id:string,revision:number,token:string,candidates:Candidate[]):Recommendation {
    return this.transaction(()=>{
      const r=this.requireRevision(id,revision);this.checkLease(r,token);
      const one=candidates.length===1&&candidates[0].positive&&!!candidates[0].fields.item;
      r.fields=one?normalizeFields(candidates[0].fields):emptyFields();r.candidates=one?[]:candidates;r.status=one?"ready":"needs_review";r.index_status=one?"ready":"not_eligible";r.method="openai";r.revision++;r.lease=null;r.error=null;r.updated_at=new Date().toISOString();this.write(r);return this.public(r);
    });
  }
  failProcess(id:string,revision:number,token:string,message:string):void {
    this.transaction(()=>{const r=this.raw(id);if(!r||r.deleted||r.revision!==revision||r.lease?.token!==token)return;r.status="failed";r.error=message;r.lease=null;r.revision++;r.updated_at=new Date().toISOString();this.write(r);});
  }
  private checkLease(r:Stored,token:string){if(!r.lease||r.lease.token!==token||r.lease.expires<Date.now())throw new AppError("STALE_PROCESS","This extraction expired. Reopen the record and retry.",409,true);}
}

const stores=new Map<string,LocalStore>();
export function getStore():LocalStore {
  const dir=resolve(/* turbopackIgnore: true */ process.env.PIPKEEP_DATA_DIR||".data");
  if(!stores.has(dir))stores.set(dir,new LocalStore(dir));return stores.get(dir)!;
}
