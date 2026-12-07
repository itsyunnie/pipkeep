"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, Bookmark, Check, ChevronRight, FolderHeart, Inbox, LoaderCircle, MapPin, Plus, Search, ShieldCheck, X } from "lucide-react";
import type { AppConfig, Recommendation, SearchResponse } from "@/lib/types";
import { normalize, queryTerms } from "@/lib/search";
import { api, errorMessage, jsonBody } from "./api";
import { CaptureDialog } from "./CaptureDialog";
import { RecordCard } from "./RecordCard";
import { SignOutButton } from "./SignOutButton";
import { RecordDialog } from "./RecordDialog";

function Pipmark() {
  return <svg className="pipmark" viewBox="0 0 40 44" fill="none" aria-hidden="true"><path d="M8 7a5 5 0 0 1 5-5h14a5 5 0 0 1 5 5v33L20 32 8 40V7Z" fill="currentColor" /><path d="M15 12h10M15 18h6" stroke="white" strokeWidth="2.5" strokeLinecap="round" /><circle cx="28" cy="29" r="8" fill="#DCE8BC" /><path d="m25 29 2 2 4-4" stroke="#42522C" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function PipkeepApp({ cloud = false }: { cloud?: boolean }) {
  const [items, setItems] = useState<Recommendation[]>([]);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState<"library" | "inbox">("library");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [searchError, setSearchError] = useState("");
  const [searching, setSearching] = useState(false);
  const [version, setVersion] = useState(0);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [selected, setSelected] = useState<Recommendation | null>(null);
  const [justSavedId, setJustSavedId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const searchForm = useRef<HTMLFormElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const needsSearchTerms = !!activeQuery && queryTerms(activeQuery).length === 0;

  async function load() {
    setLoading(true); setError("");
    try {
      await Promise.all([
        api<{ items: Recommendation[] }>("/api/recommendations").then(records => setItems(records.items)),
        api<AppConfig>("/api/config").then(setConfig),
      ]);
    } catch (error) { setError(errorMessage(error)); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!activeQuery || needsSearchTerms) { setSearchResult(null); setSearchError(""); setSearching(false); return; }
    let cancelled = false;
    setSearching(true); setSearchError("");
    api<SearchResponse>("/api/search", { method: "POST", ...jsonBody({ query: activeQuery, ...(category ? { category } : {}) }) })
      .then(result => { if (!cancelled) setSearchResult(result); })
      .catch(error => { if (!cancelled) { setSearchResult(null); setSearchError(errorMessage(error)); } })
      .finally(() => { if (!cancelled) setSearching(false); });
    return () => { cancelled = true; };
  }, [activeQuery, category, version, needsSearchTerms]);

  // On a phone the results start below the fold, so a search looked like nothing happened.
  // Bring the search box to the top when the answer would otherwise be out of sight.
  // Wait for the answer first: while it loads the page is too short to scroll that far.
  useEffect(() => {
    if (!activeQuery || searching || !results.current || !searchForm.current) return;
    if (results.current.getBoundingClientRect().top > window.innerHeight * 0.6) searchForm.current.scrollIntoView({ block: "start" });
  }, [activeQuery, searching, searchResult, searchError]);

  function changeView(next: "library" | "inbox") { setView(next); setQuery(""); setActiveQuery(""); setCategory(""); }
  function search(event: FormEvent) { event.preventDefault(); setView("library"); setActiveQuery(query.trim()); setVersion(value => value + 1); }
  function clearSearch() { setQuery(""); setActiveQuery(""); searchInput.current?.focus(); }
  function upsert(record: Recommendation) { setItems(current => [record, ...current.filter(item => item.id !== record.id)].sort((a, b) => b.created_at.localeCompare(a.created_at))); setVersion(value => value + 1); }
  const inboxCount = items.filter(item => item.status !== "ready").length;
  const categories = [...new Map(items.map(item => item.fields.category).filter((value): value is string => !!value).map(value => [normalize(value), value])).values()].sort();
  const visible = items.filter(item => (!category || normalize(item.fields.category || "") === normalize(category)) && (view !== "inbox" || item.status !== "ready"));
  const displayed = activeQuery ? (needsSearchTerms ? [] : searchResult?.results.map(hit => hit.record) ?? []) : visible;
  const isBusy = loading || searching;
  // Nothing saved yet: the page explains the three steps under the same add button and search box it will always have.
  const firstUse = !loading && !error && items.length === 0;
  const searchMode = activeQuery && searchResult ? searchResult.search_mode : config?.search_mode;
  const keywordFallback = !!activeQuery && !searching && !searchError && config?.search_mode === "hybrid" && searchResult?.search_mode === "keyword";
  const showSearchDisclosure = config?.search_mode !== "keyword";

  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Skip to recommendations</a>
    <aside className="sidebar">
      <a href="/" className="brand" aria-label="Pipkeep home"><Pipmark /><span>pipkeep<span className="brand-dot">.</span></span></a>
      <p className="brand-description">Good places.<br />People you trust.</p>
      <nav aria-label="Main navigation" className="main-nav"><button type="button" className={view === "library" ? "nav-item active" : "nav-item"} aria-current={view === "library" ? "page" : undefined} onClick={() => changeView("library")}><Bookmark size={19} />Your library<span className="nav-count">{items.length}</span></button><button type="button" className={view === "inbox" ? "nav-item active" : "nav-item"} aria-current={view === "inbox" ? "page" : undefined} onClick={() => changeView("inbox")}><Inbox size={19} />To organize{inboxCount > 0 && <span className="nav-count">{inboxCount}</span>}</button></nav>
      <div className="sidebar-note"><div className="little-book" aria-hidden="true"><Bookmark size={28} /></div><p>“What was that place<br />you told me about?”</p><span>Keep the answer here.</span></div>
      <div className="local-status"><ShieldCheck size={17} /><div><strong>{cloud ? "Saved to your account" : "Saved on this computer"}</strong><span>{cloud ? "Your private library" : "Local alpha · no account needed"}</span></div></div>
    </aside>
    <div className="main-shell">
      <header className="topbar"><div className="breadcrumb"><FolderHeart size={17} /><span>My collection</span><ChevronRight size={14} /><span>{view === "inbox" ? "To organize" : "Library"}</span></div>{cloud ? <SignOutButton /> : <span className="alpha-badge">Local alpha</span>}</header>
      <main id="main-content" className="main-content">
        <div className={view === "library" && (loading || items.length > 0) ? "page-heading page-heading-returning" : "page-heading"}><div><h1>{view === "inbox" ? "Waiting for your details." : "Your little book of good places."}</h1><p>{view === "inbox" ? "Messages Pipkeep could not file on its own: more than one place, a warning, or no details yet. Open one and choose what to keep." : "Save the places friends recommend, with their original message, and find them again later."}</p></div>{view === "library" && <button className="button button-primary add-button" type="button" onClick={() => setCaptureOpen(true)}><Plus size={18} />Add recommendation</button>}</div>
        {view === "library" && <>
        <form ref={searchForm} className="search-bar" onSubmit={search} role="search"><Search size={22} aria-hidden="true" /><label className="sr-only" htmlFor="library-search">Search recommendations</label><input ref={searchInput} id="library-search" name="query" value={query} onChange={event => setQuery(event.target.value)} placeholder="A place, a person, a detail…" maxLength={500} aria-describedby={showSearchDisclosure ? "search-data-notice" : undefined} />{query && <button type="button" className="icon-button search-clear" aria-label="Clear search" onClick={clearSearch}><X size={18} /></button>}<button type="submit" className="search-button" disabled={searching}>{searching ? <LoaderCircle size={18} className="spin" /> : "Search"}</button></form>
        <p className="search-explainer">{searchMode === "hybrid" ? "Words and meaning: a search finds what you saved even when you describe it differently." : "Keyword search: a search matches the words you saved."}{showSearchDisclosure && <span id="search-data-notice"> Search by meaning sends your saved notes, details and queries to Voyage AI. If it falls back to keywords, text may already have been sent.</span>}</p>
        {keywordFallback && <p className="search-summary" role="status">This search used keywords only.</p>}
        </>}
        {view === "library" && !firstUse && <>
        <div className="library-toolbar">{categories.length > 0 ? <div className="category-filters" role="group" aria-label="Filter by category"><button type="button" className={`filter-chip ${!category ? "selected" : ""}`} onClick={() => setCategory("")} aria-pressed={!category}>All places</button>{categories.map(value => <button key={normalize(value)} type="button" className={`filter-chip ${category && normalize(category) === normalize(value) ? "selected" : ""}`} onClick={() => setCategory(value)} aria-pressed={!!category && normalize(category) === normalize(value)}>{value}</button>)}</div> : <span />}<span className="record-count">{!isBusy && !needsSearchTerms && `${displayed.length} ${displayed.length === 1 ? "recommendation" : "recommendations"}`}</span></div>
        </>}

        {error && <div className="page-error" role="alert"><p>{error}</p><button type="button" className="button button-secondary" onClick={load}>Try again</button></div>}
        {searchError && <div className="page-error" role="alert"><p>{searchError}</p><button type="button" className="button button-secondary" onClick={() => setVersion(value => value + 1)}>Retry search</button></div>}
        {activeQuery && !searching && !searchError && <div className="search-summary" role="status"><p>{needsSearchTerms ? "Search for" : "Results for"} <strong>“{activeQuery}”</strong>{!needsSearchTerms && searchResult?.outcome === "partial" && " · Check the missing details"}</p><button className="text-link" type="button" onClick={clearSearch}>Back to all recommendations</button></div>}
        {activeQuery && !needsSearchTerms && searchResult?.degraded && !searching && <div className="incomplete-notice"><Inbox size={18} /><p>Some saved sources still need organizing, so these results may be incomplete.</p><button type="button" className="text-link" onClick={() => changeView("inbox")}>Review sources</button></div>}
        <div ref={results} aria-busy={isBusy}>
          {isBusy ? <div className="loading-state" role="status"><LoaderCircle size={25} className="spin" /><span>{searching ? "Looking through your recommendations…" : "Opening your library…"}</span></div> : !error && !searchError && displayed.length > 0 ? <div className="record-grid">{displayed.map(record => <RecordCard key={record.id} record={record} hit={activeQuery ? searchResult?.results.find(hit => hit.record.id === record.id) : undefined} onOpen={() => setSelected(record)} />)}</div> : firstUse && view === "library" && !activeQuery ?
            <section className="first-use" aria-labelledby="first-use-title">
              <h2 id="first-use-title">Nothing saved yet. Here is how it works.</h2>
              <ol className="first-use-steps" aria-label="How it works">
                <li><span className="step-number" aria-hidden="true">1</span><div><strong>Save what a friend sent you</strong><p>Use <b>Add recommendation</b> to paste their message or add the chat screenshot. The original stays exactly as it is.</p></div></li>
                <li><span className="step-number" aria-hidden="true">2</span><div><strong>{config?.ai_enabled ? "Check the details" : "Add the details"}</strong><p>{config?.ai_enabled ? "Pipkeep reads the place, who recommended it, where and why. Correct anything it got wrong." : "Note the place, who recommended it, where and why. Skip what you don’t know."}</p></div></li>
                <li><span className="step-number" aria-hidden="true">3</span><div><strong>Find it later</strong><p>Type whatever you remember into the search box: a name, a dish, a neighborhood.</p></div></li>
              </ol>
            </section> : !error && !searchError ?
            <div className="empty-state"><div className="empty-illustration" aria-hidden="true"><span className="illustration-note"><span /><span /><span /><Bookmark size={29} /></span><span className="illustration-pin"><MapPin size={24} /></span></div><h2>{needsSearchTerms ? "Try a more specific search." : activeQuery ? searchResult?.outcome === "unavailable" ? "These sources need a little context." : "No matching recommendations yet." : category ? "Nothing in this category yet." : view === "inbox" ? "Nothing is waiting." : "The next great place starts with a friend."}</h2><p>{needsSearchTerms ? "Add a name, a dish or a location. Words like “restaurant” and “place” are too common to search on their own." : activeQuery ? searchResult?.outcome === "unavailable" ? "Organize your saved sources first, then try searching again." : searchMode === "hybrid" ? "Try a name, a location or a different description from the original note." : "Try a name, a location or a word from the original note. These results use keyword search." : category ? "Choose another category or save a recommendation here." : view === "inbox" ? (items.length ? "Everything you saved is filed in your library." : "You have not saved anything yet. Start in your library.") : "Save a note or screenshot now. Remember the details later."}</p>{activeQuery ? <button type="button" className="button button-secondary" onClick={clearSearch}>Clear search</button> : category ? <button type="button" className="button button-secondary" onClick={() => setCategory("")}>Show all places</button> : view === "inbox" ? <button type="button" className="button button-secondary" onClick={() => changeView("library")}>Open your library</button> : <button type="button" className="button button-primary" onClick={() => setCaptureOpen(true)}><Plus size={18} />Keep your first recommendation</button>}</div> : null}
        </div>
        {!loading && items.some(item => item.is_sample) && <p className="sample-disclosure">Cards marked “Sample” use fictional recommendations for this demo.</p>}
        <footer className="library-footer"><Bookmark size={15} /><span>Keep the source. Remember the good stuff.</span>{inboxCount > 0 && view !== "inbox" && <button type="button" className="text-link" onClick={() => changeView("inbox")}>{inboxCount} to organize <ArrowUpRight size={14} /></button>}</footer>
      </main>
    </div>
    {notice && <div className="toast" role="status"><Check size={17} />{notice}<button type="button" className="icon-button" aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={15} /></button></div>}
    {captureOpen && <CaptureDialog cloud={cloud} aiEnabled={config?.ai_enabled} onClose={() => setCaptureOpen(false)} onSaved={record => { upsert(record); setCaptureOpen(false); setSelected(record); setJustSavedId(record.id); setNotice(config?.ai_enabled ? "Original saved. Reading the details for you…" : "Original saved. Add the details you want to remember."); }} />}
    {selected && <RecordDialog key={selected.id} initial={selected} config={config} readOnOpen={selected.id === justSavedId} onClose={() => { setSelected(null); setJustSavedId(null); }} onChange={upsert} onDelete={id => { setItems(current => current.filter(item => item.id !== id)); setSelected(null); setVersion(value => value + 1); setNotice("Recommendation and original deleted."); }} />}
  </div>;
}
