import type { Recommendation, SearchResponse, SearchHit } from "./types";
const stopwords=new Set("a an the and or for to in of at on with is was were that this it i my me you your please find remember recommended recommendation recommended restaurant restaurants place places near by who what where from".split(" "));
export function normalize(text:string):string{return text.normalize("NFKD").replace(/\p{M}/gu,"").toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu," ").replace(/\s+/g," ").trim();}
export function queryTerms(query:string):string[]{return [...new Set(normalize(query).split(" ").filter(t=>t&&!stopwords.has(t)))];}
// Small noun list for the Alpha; unknown words and names keep exact spelling.
const pluralNouns=new Map<string,string>([
  ["croissants","croissant"],["noodles","noodle"],["bakeries","bakery"],["dishes","dish"],
  ["cookies","cookie"],["brownies","brownie"],["smoothies","smoothie"],["buses","bus"]
]);
function nounForm(word:string):string{return pluralNouns.get(word)||word;}
function contains(text:string,term:string,allowPlural=true):boolean{
  if(/[\u3000-\u9fff]/.test(term))return text.includes(term);
  return text.split(" ").some(word=>word===term||(allowPlural&&nounForm(word)===nounForm(term)));
}
// A note the user typed is their own text, so it is searchable before it is organized.
// Sources waiting on unconfirmed AI suggestions stay out until someone confirms them.
function plainNote(r:Recommendation):boolean{return r.status!=="ready"&&r.method!=="ai"&&!r.candidates.length&&!!r.source.original_note?.trim();}
export const RESULT_LIMIT=20;
// What a search page shows: the best matches, up to the limit.
export function rankRecords(records:Recommendation[],query:string,category?:string):SearchResponse {
  const all=rankAllRecords(records,query,category);
  return {...all,results:all.results.slice(0,RESULT_LIMIT)};
}
// Every matching record, in order. Hybrid search re-ranks these, so the limit must not be applied before it does.
export function rankAllRecords(records:Recommendation[],query:string,category?:string):SearchResponse {
  const {searched,degraded}=searchScope(records,category);
  const terms=queryTerms(query);
  if(!terms.length)return {outcome:degraded?"unavailable":"none",results:[],degraded,search_mode:"keyword"};
  const ranked=searched.map(record=>{
    const chunks:[string,number][]=record.status==="ready"?[[record.fields.item||"",5],[record.fields.recommender||"",3],[record.fields.location||"",3],[record.fields.category||"",2],[record.fields.reason||"",2],[record.source.original_note||"",1]]:[[record.source.original_note||"",1]];
    const matched_terms=terms.filter(term=>chunks.some(([text])=>contains(normalize(text),term)));
    const exactTerms=terms.filter(term=>chunks.some(([text])=>contains(normalize(text),term,false))).length;
    const score=terms.reduce((sum,term)=>sum+chunks.reduce((n,[text,weight])=>n+(contains(normalize(text),term)?weight:0),0),0);
    const missing=terms.filter(t=>!matched_terms.includes(t));
    const hit:SearchHit={record,match:missing.length?"partial":"close",matched_terms,conflicts:missing.length?[`Not found in this saved source: ${missing.join(", ")}`]:[]};
    return {hit,score,exactTerms,coverage:matched_terms.length/terms.length};
  }).filter(r=>r.score>0).sort((a,b)=>b.coverage-a.coverage||b.exactTerms-a.exactTerms||b.score-a.score||b.hit.record.created_at.localeCompare(a.hit.record.created_at)||a.hit.record.id.localeCompare(b.hit.record.id));
  const results=ranked.map(r=>r.hit);
  return {outcome:results.length?results[0].match:degraded?"unavailable":"none",results,degraded,search_mode:"keyword"};
}
// Which records a search looks at, and whether leaving the others out makes the answer incomplete.
export function searchScope(records:Recommendation[],category?:string):{searched:Recommendation[];degraded:boolean} {
  const inCategory=(r:Recommendation)=>!category||normalize(r.fields.category||"")===normalize(category);
  // Unorganized notes have no category yet, so they are only searched when no category is selected.
  const searched=records.filter(r=>r.status==="ready"?inCategory(r):!category&&plainNote(r));
  // An unclassified capture may belong to the selected category once reviewed.
  const degraded=records.some(r=>r.status!=="ready"&&!searched.includes(r)&&(!r.fields.category||inCategory(r)));
  return {searched,degraded};
}
// Whether a piece of saved text contains a query term, by the same rules ranking uses.
export function hasTerm(text:string,term:string):boolean{return contains(normalize(text),term);}
