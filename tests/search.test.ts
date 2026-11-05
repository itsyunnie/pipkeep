import { describe, expect, it } from "vitest";
import { rankRecords, queryTerms } from "../lib/search";
import { emptyFields, type Recommendation } from "../lib/types";
function record(id:string,fields:Partial<Recommendation["fields"]>,note:string,status:Recommendation["status"]="ready"):Recommendation{return {id,capture_id:id,revision:1,status,index_status:status==="ready"?"ready":"not_eligible",fields:{...emptyFields(),...fields},source:{kind:"note",original_note:note,image_url:null,filename:null},created_at:"2026-11-02",updated_at:"2026-11-02",method:"manual",error:null,candidates:[],is_sample:true};}
const records=[record("a",{item:"Juniper Noodles",location:"Palo Alto",recommender:"Maya",category:"Restaurant"},"Maya: hand-pulled noodles near campus."),record("b",{item:"Café Lune",category:"Café",recommender:"Leo"},"Quiet tables and coffee for studying."),record("c",{item:"山边面馆",location:"北京"},"小王推荐山边面馆，好吃的面。")];
describe("source-backed keyword search",()=>{
  it("uses all supported query terms for close matches",()=>{const r=rankRecords(records,"Maya noodles near campus");expect(r.outcome).toBe("close");expect(r.results[0].record.id).toBe("a");expect(r.results[0].record.source.original_note).toContain("Maya");});
  it("labels partial matches and states missing terms",()=>{const r=rankRecords(records,"Maya sushi");expect(r.outcome).toBe("partial");expect(r.results[0].conflicts[0]).toContain("sushi");});
  it("does not fabricate results for an absent item",()=>{expect(rankRecords(records,"Antarctic penguins")).toMatchObject({outcome:"none",results:[],degraded:false});});
  it("normalizes case, diacritics, and punctuation",()=>{expect(rankRecords(records,"CAFE LUNE!").results[0].record.id).toBe("b");});
  it("supports matching Chinese source text",()=>{expect(rankRecords(records,"面馆").results[0].record.id).toBe("c");});
  it("applies explicit category filters before ranking",()=>{expect(rankRecords(records,"Maya", "Café").results).toEqual([]);});
  it("does not call an incomplete library a confident no-answer",()=>{const pending=record("pending",{},"not yet organized","needs_review");expect(rankRecords([...records,pending],"absent")).toMatchObject({outcome:"unavailable",degraded:true,results:[]});});
  it("never searches unconfirmed negative/ambiguous candidates",()=>{expect(rankRecords([record("n",{item:"Avoid This"},"Maya","needs_review")],"Maya").results).toEqual([]);});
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
