import { test,expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { emptyFields } from "../lib/types";
import { LocalStore } from "../lib/store";

test("an empty library shows the way in: one add button, the search box and three steps",async({page})=>{
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Nothing saved yet. Here is how it works."})).toBeVisible();
  await expect(page.getByRole("list",{name:"How it works"}).getByRole("listitem")).toHaveCount(3);
  // One button to add, and the search box is already where it will be later.
  await expect(page.getByRole("button",{name:"Add recommendation",exact:true})).toHaveCount(1);
  await expect(page.getByRole("search")).toBeVisible();
  await expect(page.getByRole("group",{name:"Filter by category"})).toHaveCount(0);
  // A search here answers like any other search, then the steps come back.
  await page.getByRole("textbox",{name:"Search recommendations"}).fill("ramen");
  await page.getByRole("button",{name:"Search",exact:true}).click();
  await expect(page.getByRole("heading",{name:"No matching recommendations yet."})).toBeVisible();
  await page.getByRole("button",{name:"Clear search",exact:true}).last().click();
  await expect(page.getByRole("heading",{name:"Nothing saved yet. Here is how it works."})).toBeVisible();
  await page.getByRole("button",{name:"Add recommendation",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Add recommendation",exact:true})).toBeVisible();
  await expect(page.getByLabel("Original note",{exact:true})).toBeVisible();
});

test("on a phone the save button and the search results stay in view",async({page,request})=>{
  const name=`Phone Cafe ${Date.now()}`;
  const created=await request.post("/api/recommendations",{data:{capture_id:randomUUID(),note:`Leo: ${name} has quiet tables`,fields:{...emptyFields(),item:name}}});
  const {record}=await created.json();
  try {
    await page.setViewportSize({width:375,height:667});
    await page.goto("/");
    await page.getByRole("button",{name:"Add recommendation",exact:true}).click();
    await expect(page.getByRole("button",{name:"Save original",exact:true})).toBeInViewport();
    await page.getByRole("button",{name:"Cancel",exact:true}).click();
    await page.getByRole("textbox",{name:"Search recommendations"}).fill(name);
    await page.getByRole("button",{name:"Search",exact:true}).click();
    // The whole card, not a sliver at the bottom edge.
    await expect(page.getByRole("button",{name:`Open ${name}`})).toBeInViewport({ratio:0.9});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  } finally { await request.delete(`/api/recommendations/${record.id}`); }
});

test("the To organize tab explains itself and leaves adding and searching to the library",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:/To organize/}).click();
  await expect(page.getByRole("heading",{name:"Waiting for your details."})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Nothing is waiting."})).toBeVisible();
  await expect(page.getByRole("search")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Add recommendation",exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"Open your library"}).click();
  await expect(page.getByRole("search")).toBeVisible();
});

test("note capture, durable reload, field edit, search, source and deletion",async({page})=>{
  const name=`Noodle House ${Date.now()}`;
  await page.goto("/");
  await page.getByRole("button",{name:"Add recommendation",exact:true}).click();
  await page.getByLabel("Original note",{exact:true}).fill(`Maya: Try ${name} in Palo Alto. Their mushroom noodles are great.`);
  await page.getByRole("button",{name:"Save original",exact:true}).click();
  await expect(page.getByText("Original saved",{exact:true})).toBeVisible();
  await page.getByLabel("Place or recommendation").fill(name);
  await page.getByLabel("Recommended by",{exact:true}).fill("Maya");
  await page.getByLabel("Location",{exact:true}).fill("Palo Alto");
  await page.getByLabel("Category",{exact:true}).fill("Restaurant");
  await page.getByLabel("Why keep it?",{exact:true}).fill("Mushroom noodles");
  await page.getByRole("button",{name:"Save details",exact:true}).click();
  await expect(page.getByText("Saved. The original is unchanged.")).toBeVisible();
  await page.getByRole("button",{name:"Done",exact:true}).click();
  await page.reload();
  await page.getByRole("button",{name:new RegExp(name)}).first().click();
  await expect(page.locator(".original-note")).toContainText("Maya: Try");
  await page.getByLabel("Why keep it?",{exact:true}).fill("Mushroom noodles for lunch");
  await page.getByRole("button",{name:"Save details",exact:true}).click();
  await expect(page.getByText("Saved. The original is unchanged.")).toBeVisible();
  await expect(page.locator(".original-note")).not.toContainText("for lunch");
  await page.getByRole("button",{name:"Done",exact:true}).click();
  await page.getByRole("textbox",{name:"Search recommendations"}).fill("Maya mushroom lunch");
  await page.getByRole("button",{name:"Search",exact:true}).click();
  await expect(page.locator(".record-grid")).toContainText(name);
  await page.getByRole("button",{name:new RegExp(name)}).first().click();
  await page.getByRole("button",{name:"Delete recommendation",exact:true}).click();
  await page.getByRole("button",{name:"Delete permanently",exact:true}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".record-grid")).toHaveCount(0);
});

test("screenshot capture keeps the real original and supports manual organization",async({page,request})=>{
  // A decoder-produced image avoids relying on a hand-authored binary fixture.
  const sharp=(await import("sharp")).default;
  const png=await sharp({create:{width:160,height:100,channels:3,background:"#eee8f6"}}).png().toBuffer();
  await page.goto("/");await page.getByRole("button",{name:"Add recommendation",exact:true}).click();
  await page.locator("#capture-image").setInputFiles({name:"synthetic-source.png",mimeType:"image/png",buffer:png});
  await page.getByRole("button",{name:"Save original",exact:true}).click();
  await expect(page.getByRole("img",{name:"Original recommendation screenshot"})).toBeVisible();
  await page.getByRole("img",{name:"Original recommendation screenshot"}).evaluate(image=>(image as HTMLImageElement).decode());
  const src=await page.getByRole("img",{name:"Original recommendation screenshot"}).getAttribute("src");
  const image=await request.get(src!);expect(Buffer.compare(await image.body(),png)).toBe(0);
  await expect(page.getByText("Manual organization",{exact:false})).toBeVisible();
  await page.getByLabel("Place or recommendation").fill("Screenshot Place");
  await page.getByRole("button",{name:"Save details",exact:true}).click();
  await expect(page.getByText("Saved. The original is unchanged.")).toBeVisible();
  await page.getByRole("button",{name:"Delete recommendation",exact:true}).click();await page.getByRole("button",{name:"Delete permanently",exact:true}).click();
  expect((await request.get(src!)).status()).toBe(404);
});

test("no model key returns a truthful error and preserves original input",async({request})=>{
  const create=await request.post("/api/recommendations",{data:{capture_id:randomUUID(),note:"An original note without configured AI"}});expect(create.status()).toBe(201);
  const {record}=await create.json();const result=await request.post(`/api/recommendations/${record.id}/process`,{data:{revision:record.revision}});
  expect(result.status()).toBe(503);expect((await result.json()).error.code).toBe("AI_UNAVAILABLE");
  const read=await request.get(`/api/recommendations/${record.id}`);expect((await read.json()).record.source.original_note).toBe("An original note without configured AI");
  await request.delete(`/api/recommendations/${record.id}`);
});

test("invalid uploads and foreign origins are rejected",async({request})=>{
  const invalid=await request.post("/api/recommendations",{multipart:{capture_id:randomUUID(),image:{name:"bad.jpg",mimeType:"image/jpeg",buffer:Buffer.from([255,216,255,0])}}});expect(invalid.status()).toBe(415);
  const attack=await request.post("/api/recommendations",{headers:{Origin:"https://foreign.example"},data:{capture_id:randomUUID(),note:"injected"}});expect(attack.status()).toBe(403);
});

test("API prevents stale edits and preserves distinct repeated recommendations",async({request})=>{
  const capture={capture_id:randomUUID(),note:"A friend recommended Quiet Cafe",fields:{...emptyFields(),item:"Quiet Cafe"}};
  const a=(await (await request.post("/api/recommendations",{data:capture})).json()).record;
  const retry=(await (await request.post("/api/recommendations",{data:capture})).json()).record;expect(retry.id).toBe(a.id);
  const b=(await (await request.post("/api/recommendations",{data:{...capture,capture_id:randomUUID()}})).json()).record;expect(b.id).not.toBe(a.id);
  expect((await request.patch(`/api/recommendations/${a.id}`,{data:{revision:a.revision,fields:{...capture.fields,reason:"Quiet tables"}}})).status()).toBe(200);
  expect((await request.patch(`/api/recommendations/${a.id}`,{data:{revision:a.revision,fields:capture.fields}})).status()).toBe(409);
  await request.delete(`/api/recommendations/${a.id}`);await request.delete(`/api/recommendations/${b.id}`);
});

test("mobile layout and keyboard dialog controls work without horizontal overflow",async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto("/");
  await expect(page.getByRole("heading",{level:1})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.getByRole("button",{name:"Add recommendation",exact:true}).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Add recommendation",exact:true})).toBeFocused();
});

test("category variants share one filter in browse and search without changing saved labels",async({page,request})=>{
  const records:{id:string;category:string}[]=[];
  try {
    for (const category of ["Café","café","CAFE","Restaurant"]) {
      const response=await request.post("/api/recommendations",{data:{capture_id:randomUUID(),note:"A quiet corner for espresso",fields:{...emptyFields(),item:`Corner ${category}`,category}}});
      expect(response.status()).toBe(201);
      records.push({id:(await response.json()).record.id,category});
    }
    await page.goto("/");
    const filters=page.getByRole("group",{name:"Filter by category"});
    const cafe=filters.getByRole("button",{name:/^caf[eé]$/i});
    await expect(cafe).toHaveCount(1);
    await cafe.click();
    await expect(cafe).toHaveAttribute("aria-pressed","true");
    await expect(page.locator(".record-card")).toHaveCount(3);
    await expect(page.getByRole("button",{name:"Open Corner Restaurant",exact:true})).toHaveCount(0);
    await page.getByRole("textbox",{name:"Search recommendations"}).fill("espresso");
    await page.getByRole("button",{name:"Search",exact:true}).click();
    await expect(page.locator(".match-label")).toHaveCount(3);
    await expect(page.getByRole("button",{name:"Open Corner Restaurant",exact:true})).toHaveCount(0);
    for (const {id,category} of records) {
      expect((await (await request.get(`/api/recommendations/${id}`)).json()).record.fields.category).toBe(category);
    }
  } finally {
    for (const {id} of records) await request.delete(`/api/recommendations/${id}`);
  }
});

test("a screenshot without details is not searched and marks results incomplete",async({page,request})=>{
  const sharp=(await import("sharp")).default;
  const png=await sharp({create:{width:160,height:100,channels:3,background:"#eee8f6"}}).png().toBuffer();
  const response=await request.post("/api/recommendations",{multipart:{capture_id:randomUUID(),image:{name:"chat.png",mimeType:"image/png",buffer:png}}});
  expect(response.status()).toBe(201);
  const {record}=await response.json();
  try {
    await page.goto("/");
    await page.getByRole("textbox",{name:"Search recommendations"}).fill("zzqx-nothing-saved");
    await page.getByRole("button",{name:"Search",exact:true}).click();
    await expect(page.getByRole("heading",{name:"These sources need a little context."})).toBeVisible();
  } finally {
    await request.delete(`/api/recommendations/${record.id}`);
  }
});

test("ignored-word searches ask for specifics; an unorganized note is found by its own words",async({page,request})=>{
  const response=await request.post("/api/recommendations",{data:{capture_id:randomUUID(),note:"A friend mentioned espresso"}});
  expect(response.status()).toBe(201);
  const {record}=await response.json();
  try {
    await page.goto("/");
    for (const query of ["restaurant","place","recommended","the near what"]) {
      await page.getByRole("textbox",{name:"Search recommendations"}).fill(query);
      await page.getByRole("button",{name:"Search",exact:true}).click();
      await expect(page.getByRole("heading",{name:"Try a more specific search."})).toBeVisible();
      await expect(page.getByText("Add a name, a dish or a location.",{exact:false})).toBeVisible();
      await expect(page.locator(".incomplete-notice")).toHaveCount(0);
      await expect(page.locator(".record-count")).toBeEmpty();
    }
    await page.getByRole("textbox",{name:"Search recommendations"}).fill("espresso");
    await page.getByRole("button",{name:"Search",exact:true}).click();
    const card=page.locator(".record-card",{hasText:"A friend mentioned espresso"});
    await expect(card).toHaveCount(1);
    await expect(card.locator(".review-label")).toHaveText("Needs review");
    await expect(card.locator(".match-label")).toHaveText("Close match");
    await expect(page.locator(".incomplete-notice")).toHaveCount(0);
  } finally {
    await request.delete(`/api/recommendations/${record.id}`);
  }
});

test("with AI connected, a new capture is read automatically; reopening it does not read it again",async({page})=>{
  // The browser tests run without a model key, so the two AI answers are stubbed here.
  let calls=0;
  await page.route("**/api/config",route=>route.fulfill({json:{mode:"local",ai_enabled:true,search_mode:"keyword",storage:"sqlite"}}));
  await page.route("**/api/recommendations/*/process",async route=>{
    calls++;
    const id=route.request().url().split("/").at(-2)!;
    const {record}=await (await page.request.get(`/api/recommendations/${id}`)).json();
    await route.fulfill({json:{record:{...record,revision:record.revision+2,status:"ready",index_status:"ready",method:"ai",fields:{item:"Stubbed Noodle Bar",recommender:"Maya",location:"Palo Alto",category:null,reason:"Great noodles"}}}});
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Add recommendation",exact:true}).click();
  await page.getByLabel("Original note",{exact:true}).fill("Maya: Try Stubbed Noodle Bar in Palo Alto. Great noodles.");
  await page.getByRole("button",{name:"Save original",exact:true}).click();
  await expect(page.getByText("Details extracted. Check them against the original.")).toBeVisible();
  await expect(page.getByLabel("Place or recommendation")).toHaveValue("Stubbed Noodle Bar");
  await expect(page.getByLabel("Recommended by",{exact:true})).toHaveValue("Maya");
  expect(calls).toBe(1);
  await page.getByRole("button",{name:"Done",exact:true}).click();
  await page.getByRole("button",{name:/Stubbed Noodle Bar/}).first().click();
  // Once AI has filled the record, reading again is a quiet link and the main button is gone.
  await expect(page.getByRole("button",{name:"Read the original again"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Extract from original"})).toHaveCount(0);
  expect(calls).toBe(1);
  await page.getByRole("button",{name:"Delete recommendation"}).click();
  await page.getByRole("button",{name:"Delete permanently"}).click();
});

test("other suggestions survive reopening and retry an interrupted save without duplicating",async({page,request},testInfo)=>{
  const tag=Date.now();
  const first=`First Cafe ${tag}`, second=`Second Diner ${tag}`, warning=`Avoided Bar ${tag}`;
  const directory=testInfo.config.webServer?.env?.PIPKEEP_DATA_DIR;
  if(!directory)throw new Error("This local test needs the configured isolated data directory");
  const store=new LocalStore(directory);
  await page.route("**/api/config",route=>route.fulfill({json:{mode:"local",ai_enabled:true,search_mode:"keyword",storage:"sqlite"}}));
  await page.route("**/api/recommendations/*/process",async route=>{
    const id=route.request().url().split("/").at(-2)!;
    const record=store.get(id), lease=store.beginProcess(id,record.revision);
    const candidate=(item:string,positive:boolean)=>({fields:{...emptyFields(),item,recommender:"Sam"},positive,evidence:`Sam mentioned ${item}`});
    // Only the model is stubbed. Candidate persistence and subsequent requests use the real store/routes.
    const extracted=store.finishProcess(id,lease.record.revision,lease.token,[candidate(first,true),candidate(second,true),candidate(warning,false)]);
    await route.fulfill({json:{record:extracted}});
  });
  let release!:()=>void, inserted!:()=>void;
  const delayed=new Promise<void>(resolve=>{release=resolve;}), committed=new Promise<void>(resolve=>{inserted=resolve;});
  let attempts=0;
  await page.route("**/api/recommendations/*/candidates",async route=>{
    if(++attempts!==1)return route.continue();
    const response=await route.fetch();
    expect(response.status()).toBe(201);
    inserted();await delayed;
    await route.fulfill({status:503,json:{error:{message:"Synthetic lost-response fixture"}}});
  });
  try {
    await page.goto("/");
    await page.getByRole("button",{name:"Add recommendation",exact:true}).click();
    await page.getByLabel("Original note",{exact:true}).fill(`Sam: ${first} for coffee, ${second} for pancakes, skip ${warning}.`);
    await page.getByRole("button",{name:"Save original",exact:true}).click();
    const dialog=page.getByRole("dialog");
    await expect(dialog.getByText("This message has 3 suggestions. Choose one for this record.")).toBeVisible();
    await expect(dialog.getByText("After you save it, you can save the others too.")).toBeVisible();
    await dialog.getByRole("button",{name:new RegExp(first)}).click();
    await expect(dialog.getByRole("button",{name:new RegExp(first)})).toHaveAttribute("aria-pressed","true");
    await expect(dialog.getByLabel("Place or recommendation")).toHaveValue(first);
    await dialog.getByRole("button",{name:"Save details",exact:true}).click();
    // The other recommendation is offered; the warning is not.
    const also=dialog.getByRole("group",{name:"Also in this message"});
    await expect(also).toContainText(second);
    await expect(also).not.toContainText(warning);
    await dialog.getByRole("button",{name:"Done",exact:true}).click();
    await page.reload();
    await page.getByRole("button",{name:`Open ${first}`,exact:true}).click();
    await expect(also).toContainText(second);
    await also.getByRole("button",{name:"Save this one too",exact:true}).click();
    await committed;
    for(const name of ["Close dialog","Done","Delete recommendation","Save details"])await expect(dialog.getByRole("button",{name,exact:true})).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    release();
    await expect(dialog.getByRole("alert")).toContainText("Synthetic lost-response fixture");
    await dialog.getByRole("button",{name:"Done",exact:true}).click();
    await page.reload();
    await page.getByRole("button",{name:`Open ${first}`,exact:true}).click();
    await also.getByRole("button",{name:"Save this one too",exact:true}).click();
    await expect(also.getByText("Saved to your library")).toBeVisible();
    await expect(also.getByRole("button",{name:"Save this one too",exact:true})).toHaveCount(0);
    const {items}=await (await request.get("/api/recommendations")).json();
    const saved=items.filter((record:{fields:{item:string|null}})=>record.fields.item===first||record.fields.item===second);
    expect(saved).toHaveLength(2);
    // Both keep the same original message, and the second one keeps its own details.
    expect(new Set(saved.map((record:{source:{original_note:string}})=>record.source.original_note)).size).toBe(1);
    expect(saved.find((record:{fields:{item:string|null}})=>record.fields.item===second).fields.recommender).toBe("Sam");
  } finally {
    release();
    const {items}=await (await request.get("/api/recommendations")).json();
    for (const record of items) if (record.source.original_note?.includes(String(tag))) await request.delete(`/api/recommendations/${record.id}`);
    store.close();
  }
});

for (const editing of ["none", "draft", "saved"] as const) {
  test(`a late AI configuration reads a new capture without replacing ${editing} edits`,async({page})=>{
    let releaseConfig!: () => void;
    const configReady = new Promise<void>(resolve => { releaseConfig = resolve; });
    let calls = 0;
    await page.route("**/api/config",async route=>{
      await configReady;
      await route.fulfill({json:{mode:"local",ai_enabled:true,search_mode:"keyword",storage:"sqlite"}});
    });
    await page.route("**/api/recommendations/*/process",async route=>{
      calls++;
      const id=route.request().url().split("/").at(-2)!;
      const {record}=await (await page.request.get(`/api/recommendations/${id}`)).json();
      await route.fulfill({json:{record:{...record,status:"ready",method:"ai",fields:{...emptyFields(),item:"Late configuration café"}}}});
    });
    await page.goto("/");
    await page.getByRole("button",{name:"Add recommendation",exact:true}).click();
    await page.getByLabel("Original note",{exact:true}).fill("Maya: Try the late configuration café.");
    await page.getByRole("button",{name:"Save original",exact:true}).click();
    await expect(page.getByText("Original saved",{exact:true})).toBeVisible();
    if (editing !== "none") await page.getByLabel("Place or recommendation").fill("My own details");
    if (editing === "saved") {
      await page.getByRole("button",{name:"Save details",exact:true}).click();
      await expect(page.getByText("Saved. The original is unchanged.")).toBeVisible();
    }
    releaseConfig();
    if (editing === "none") {
      await expect(page.getByText("Details extracted. Check them against the original.")).toBeVisible();
      await expect(page.getByLabel("Place or recommendation")).toHaveValue("Late configuration café");
      expect(calls).toBe(1);
    } else {
      await expect(page.getByRole("button",{name:"Extract from original"})).toBeDisabled();
      await expect(page.getByLabel("Place or recommendation")).toHaveValue("My own details");
      expect(calls).toBe(0);
    }
    await page.getByRole("button",{name:"Done",exact:true}).click();
    const savedCard = page.locator(".record-card",{hasText:"Maya: Try the late configuration café."});
    await expect(savedCard).toHaveCount(1);
    await savedCard.click();
    expect(calls).toBe(editing === "none" ? 1 : 0);
    await page.getByRole("button",{name:"Delete recommendation"}).click();
    await page.getByRole("button",{name:"Delete permanently"}).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}
test("search feedback follows the response mode and clears after a hybrid search",async({page,request})=>{
  const created=await request.post("/api/recommendations",{data:{capture_id:randomUUID(),note:"Leo: quiet coffee tables",fields:{...emptyFields(),item:"Quiet Cafe"}}});
  const {record}=await created.json();
  try {
    await page.route("**/api/config",route=>route.fulfill({json:{mode:"local",ai_enabled:false,search_mode:"hybrid",storage:"sqlite"}}));
    await page.route("**/api/search",route=>{
      const query=route.request().postDataJSON().query;
      const mode=query==="coffee"?"keyword":"hybrid";
      const empty=query==="no nearby result";
      return route.fulfill({json:{outcome:empty?"none":mode==="keyword"?"close":"partial",degraded:false,search_mode:mode,results:empty?[]:[{record,match:mode==="keyword"?"close":"partial",matched_terms:["coffee"],conflicts:mode==="keyword"?[]:["Not found in this saved source: calm"]}]}});
    });
    await page.goto("/");
    await expect(page.locator(".search-explainer")).toContainText("Words and meaning");
    await expect(page.locator("#search-data-notice")).toContainText("Voyage AI");
    await expect(page.getByRole("textbox",{name:"Search recommendations"})).toHaveAttribute("aria-describedby","search-data-notice");
    await page.getByRole("textbox",{name:"Search recommendations"}).fill("coffee");
    await page.getByRole("button",{name:"Search",exact:true}).click();
    await expect(page.locator(".search-explainer")).toContainText("Keyword search");
    await expect(page.getByText("This search used keywords only.",{exact:true})).toBeVisible();
    await expect(page.locator("#search-data-notice")).toContainText("text may already have been sent");
    await expect(page.locator(".match-label")).toHaveText("Close match");
    await page.getByRole("textbox",{name:"Search recommendations"}).fill("calm coffee");
    await page.getByRole("button",{name:"Search",exact:true}).click();
    await expect(page.locator(".search-explainer")).toContainText("Words and meaning");
    await expect(page.getByText("This search used keywords only.",{exact:true})).toHaveCount(0);
    await expect(page.locator(".match-label")).toHaveText("Partial match");
    await expect(page.locator(".match-detail")).toContainText("calm");
    await page.getByRole("textbox",{name:"Search recommendations"}).fill("no nearby result");
    await page.getByRole("button",{name:"Search",exact:true}).click();
    await expect(page.getByText("Try a name, a location or a different description from the original note.",{exact:true})).toBeVisible();
    await page.setViewportSize({width:390,height:844});
    await expect(page.locator("#search-data-notice")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  } finally { await request.delete(`/api/recommendations/${record.id}`); }
});
