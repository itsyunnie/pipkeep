import { describe, expect, it } from "vitest";
import { rankRecords, queryTerms } from "../lib/search";
import { emptyFields, type Recommendation } from "../lib/types";
function record(id:string,fields:Partial<Recommendation["fields"]>,note:string,status:Recommendation["status"]="ready"):Recommendation{return {id,capture_id:id,revision:1,status,index_status:status==="ready"?"ready":"not_eligible",fields:{...emptyFields(),...fields},source:{kind:"note",original_note:note,image_url:null,filename:null},created_at:"2026-11-02",updated_at:"2026-11-02",method:"manual",error:null,candidates:[],is_sample:true};}
function unorganized(id:string,note:string):Recommendation{return {...record(id,{},note,"needs_review"),method:null};}
const records=[record("a",{item:"Juniper Noodles",location:"Palo Alto",recommender:"Maya",category:"Restaurant"},"Maya: hand-pulled noodles near campus."),record("b",{item:"Café Lune",category:"Café",recommender:"Leo"},"Quiet tables and coffee for studying."),record("c",{item:"山边面馆",location:"北京"},"小王推荐山边面馆，好吃的面。")];
describe("source-backed keyword search",()=>{
  it("uses all supported query terms for close matches",()=>{const r=rankRecords(records,"Maya noodles near campus");expect(r.outcome).toBe("close");expect(r.results[0].record.id).toBe("a");expect(r.results[0].record.source.original_note).toContain("Maya");});
  it("labels partial matches and states missing terms",()=>{const r=rankRecords(records,"Maya sushi");expect(r.outcome).toBe("partial");expect(r.results[0].conflicts[0]).toContain("sushi");});
  it("does not fabricate results for an absent item",()=>{expect(rankRecords(records,"Antarctic penguins")).toMatchObject({outcome:"none",results:[],degraded:false});});
  it("normalizes case, diacritics, and punctuation",()=>{expect(rankRecords(records,"CAFE LUNE!").results[0].record.id).toBe("b");});
  it("supports matching Chinese source text",()=>{expect(rankRecords(records,"面馆").results[0].record.id).toBe("c");});
  it("applies explicit category filters before ranking",()=>{expect(rankRecords(records,"Maya", "Café").results).toEqual([]);});
  it("finds a saved note by its original text before it is organized",()=>{
    const r=rankRecords([...records,unorganized("pending","Priya: Harbor Coffee in Redwood City, best cortado.")],"cortado Redwood City");
    expect(r).toMatchObject({outcome:"close",degraded:false});
    expect(r.results.map(hit=>[hit.record.id,hit.record.status])).toEqual([["pending","needs_review"]]);
  });
  it("gives a plain no-answer once every unorganized note has been searched",()=>{expect(rankRecords([...records,unorganized("pending","not yet organized")],"absent")).toMatchObject({outcome:"none",degraded:false,results:[]});});
  it("does not call an incomplete library a confident no-answer",()=>{const screenshot={...unorganized("pending",""),source:{kind:"image" as const,original_note:null,image_url:"/api/recommendations/pending/source",filename:"chat.png"}};expect(rankRecords([...records,screenshot],"absent")).toMatchObject({outcome:"unavailable",degraded:true,results:[]});});
  it("matches an unorganized note on its original text only, never on unconfirmed fields",()=>{
    const draft={...unorganized("draft","best cortado, sit outside"),fields:{...emptyFields(),item:"Harbor Coffee"}};
    expect(rankRecords([draft],"Harbor").results).toEqual([]);
    expect(rankRecords([draft],"cortado").results.map(hit=>hit.record.id)).toEqual(["draft"]);
  });
  it("never searches sources that are waiting on unconfirmed AI suggestions",()=>{
    const suggested={...unorganized("n","Maya: skip the ramen place, try Juniper instead."),method:"openai" as const,candidates:[{fields:{...emptyFields(),item:"Ramen place"},positive:false,evidence:"skip the ramen place"},{fields:{...emptyFields(),item:"Juniper"},positive:true,evidence:"try Juniper instead"}]};
    expect(rankRecords([suggested],"Maya ramen")).toMatchObject({outcome:"unavailable",degraded:true,results:[]});
  });
  it("leaves unorganized notes out of a category search and says the result is incomplete",()=>{expect(rankRecords([...records,unorganized("pending","Leo: cortado at the corner cafe")],"cortado","Café")).toMatchObject({outcome:"unavailable",degraded:true,results:[]});});
  it("keeps unclassified captures in the completeness check for category searches",()=>{const pending=record("pending",{},"screenshot waiting for review","needs_review");expect(rankRecords([...records,pending],"absent","Restaurant")).toMatchObject({outcome:"unavailable",degraded:true});});
  it("does not treat part of an English word as a match",()=>{expect(rankRecords(records,"nood").results).toEqual([]);});
  it("treats singular and plural forms as the same word",()=>{
    const bakery=record("d",{item:"Little Fig Bakery",category:"Bakery"},"Ben: almond croissants, go early on Saturday.");
    const all=[...records,bakery];
    expect(rankRecords(all,"croissant").results[0]?.record.id).toBe("d");
    expect(rankRecords(all,"bakeries").results[0]?.record.id).toBe("d");
    const r=rankRecords(all,"Maya noodle");
    expect(r.outcome).toBe("close");expect(r.results[0].record.id).toBe("a");
  });
  it.each([["cookie","cookies"],["brownie","brownies"],["smoothie","smoothies"],["bus","buses"],["dish","dishes"]])("matches the supported noun pair %s / %s in both directions",(singular,plural)=>{
    expect(rankRecords([record("plural",{},plural)],singular)).toMatchObject({outcome:"close",results:[{matched_terms:[singular]}]});
    expect(rankRecords([record("singular",{},singular)],plural)).toMatchObject({outcome:"close",results:[{matched_terms:[plural]}]});
  });
  it.each([["Han","Hans"],["Alexi","Alexis"]])("keeps %s distinct from %s in names and original notes",(name,other)=>{
    const people=[record("other",{recommender:other},`${other}: coffee.`),record("exact",{recommender:name},`${name}: coffee.`)];
    expect(rankRecords(people,name).results.map(r=>r.record.id)).toEqual(["exact"]);
    expect(rankRecords([people[0]],name)).toMatchObject({outcome:"none",results:[]});
    expect(rankRecords([people[1]],other)).toMatchObject({outcome:"none",results:[]});
  });
  it("does not turn unsupported word fragments into plural matches",()=>{
    expect(rankRecords([record("hummus",{item:"Hummus"},"Try the hummus.")],"hummu")).toMatchObject({outcome:"none",results:[]});
    expect(rankRecords([record("glass",{},"glass")],"glas").results).toEqual([]);
  });
  it("ranks exact words before plural variants when query coverage is equal",()=>{
    const variants=record("variants",{item:"Cookies",category:"Cookies",reason:"Cookies"},"Cookies");
    const exact=record("exact",{},"A cookie from Maya.");
    expect(rankRecords([variants,exact],"cookie").results.map(r=>r.record.id)).toEqual(["exact","variants"]);
  });
  it("keeps complete plural matches ahead of partial exact matches",()=>{
    const complete=record("complete",{},"Maya brought cookies.");
    const partial=record("partial",{item:"Cookie"},"Cookie");
    expect(rankRecords([partial,complete],"Maya cookie").results.map(r=>[r.record.id,r.match])).toEqual([["complete","close"],["partial","partial"]]);
  });
  it("breaks equal coverage, score and timestamp ties by ID",()=>{
    const tied=[record("b",{item:"Coffee"},"Coffee"),record("a",{item:"Coffee"},"Coffee")];
    expect(rankRecords(tied,"coffee").results.map(r=>r.record.id)).toEqual(["a","b"]);
    expect(rankRecords([...tied].reverse(),"coffee").results.map(r=>r.record.id)).toEqual(["a","b"]);
  });
  it("handles empty/stopword-only queries without matching everything",()=>{expect(queryTerms(" the near what ")).toEqual([]);expect(rankRecords(records,"the").results).toEqual([]);});
});
