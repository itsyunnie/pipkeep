import type { Recommendation, SearchResponse, SearchHit } from "./types";
const stopwords=new Set("a an the and or for to in of at on with is was were that this it i my me you your please find remember recommended recommendation recommended restaurant restaurants place places near by who what where from".split(" "));
export function normalize(text:string):string{return text.normalize("NFKD").replace(/\p{M}/gu,"").toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu," ").replace(/\s+/g," ").trim();}
export function queryTerms(query:string):string[]{return [...new Set(normalize(query).split(" ").filter(t=>t&&!stopwords.has(t)))];}
function contains(text:string,term:string):boolean{return /[\u3000-\u9fff]/.test(term)?text.includes(term):text.split(" ").includes(term);}
export function rankRecords(records:Recommendation[],query:string,category?:string):SearchResponse {
  const scoped=records.filter(r=>!category||normalize(r.fields.category||"")===normalize(category));
  // An unclassified capture may belong to the selected category once reviewed.
  const degraded=records.some(r=>r.status!=="ready"&&(!category||!r.fields.category||normalize(r.fields.category)===normalize(category)));
  const terms=queryTerms(query);
  if(!terms.length)return {outcome:degraded?"unavailable":"none",results:[],degraded,search_mode:"keyword"};
  const ranked=scoped.filter(r=>r.status==="ready").map(record=>{
    const chunks:[string,number][]=[[record.fields.item||"",5],[record.fields.recommender||"",3],[record.fields.location||"",3],[record.fields.category||"",2],[record.fields.reason||"",2],[record.source.original_note||"",1]];
    const matched_terms=terms.filter(term=>chunks.some(([text])=>contains(normalize(text),term)));
    const score=terms.reduce((sum,term)=>sum+chunks.reduce((n,[text,weight])=>n+(contains(normalize(text),term)?weight:0),0),0);
    const missing=terms.filter(t=>!matched_terms.includes(t));
    const hit:SearchHit={record,match:missing.length?"partial":"close",matched_terms,conflicts:missing.length?[`Not found in this saved source: ${missing.join(", ")}`]:[]};
    return {hit,score,coverage:matched_terms.length/terms.length};
  }).filter(r=>r.score>0).sort((a,b)=>b.coverage-a.coverage||b.score-a.score||b.hit.record.created_at.localeCompare(a.hit.record.created_at));
  const results=ranked.slice(0,20).map(r=>r.hit);
  return {outcome:results.length?results[0].match:degraded?"unavailable":"none",results,degraded,search_mode:"keyword"};
}
