"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Check, ExternalLink, FileText, Image as ImageIcon, LoaderCircle, PencilLine, Sparkles, Trash2 } from "lucide-react";
import { FIELD_KEYS, type AppConfig, type Fields, type Recommendation } from "@/lib/types";
import { Modal } from "./Modal";
import { api, errorMessage, jsonBody, RequestError } from "./api";

const labels = { item: "Place or recommendation", recommender: "Recommended by", location: "Location", category: "Category", reason: "Why keep it?" };
const placeholders = { item: "Name the place you want to remember", recommender: "Who told you about it?", location: "Neighborhood, city or a familiar landmark", category: "Restaurant, café, outdoors…", reason: "What made this recommendation worth keeping?" };

export function RecordDialog({ initial, config, readOnOpen = false, onClose, onChange, onDelete }: {
  initial: Recommendation; config: AppConfig | null; readOnOpen?: boolean; onClose: () => void;
  onChange: (record: Recommendation) => void; onDelete: (id: string) => void;
}) {
  const [record, setRecord] = useState(initial);
  const [fields, setFields] = useState<Fields>(initial.fields);
  const [busy, setBusy] = useState<"save" | "extract" | "delete" | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [stale, setStale] = useState(false);
  const [dirty, setDirty] = useState(false);
  const readStarted = useRef(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (stale) return;
    setBusy("save"); setError(""); setMessage("");
    try {
      const result = await api<{ record: Recommendation }>(`/api/recommendations/${record.id}`, { method: "PATCH", ...jsonBody({ revision: record.revision, fields }) });
      setRecord(result.record); setFields(result.record.fields); onChange(result.record); setMessage("Saved. The original is unchanged."); setDirty(false);
    } catch (error) { setError(errorMessage(error)); if (error instanceof RequestError && error.status === 409) setStale(true); }
    finally { setBusy(null); }
  }
  async function reload() {
    setBusy("save"); setError("");
    try { const result = await api<{ record: Recommendation }>(`/api/recommendations/${record.id}`); setRecord(result.record); setFields(result.record.fields); onChange(result.record); setStale(false); setDirty(false); setMessage("Loaded the latest saved details."); }
    catch (error) { setError(errorMessage(error)); } finally { setBusy(null); }
  }
  const extract = useCallback(async () => {
    if (stale) return;
    readStarted.current = true;
    setBusy("extract"); setError(""); setMessage("");
    try {
      const result = await api<{ record: Recommendation }>(`/api/recommendations/${record.id}/process`, { method: "POST", ...jsonBody({ revision: record.revision }) });
      setRecord(result.record); setFields(result.record.fields); onChange(result.record);
      setMessage(result.record.status === "ready" ? "Details extracted. Check them against the original." : "Review the suggestions and choose one recommendation to keep.");
    } catch (error) {
      if (error instanceof RequestError && error.status === 409) {
        setStale(true); setError(errorMessage(error));
        return;
      }
      setError(`${errorMessage(error)} Your original is saved; you can still enter the details yourself.`);
      // A failed process can advance the revision, but another tab may have edited the fields.
      try {
        const latest = await api<{ record: Recommendation }>(`/api/recommendations/${record.id}`);
        if (latest.record.method !== record.method || FIELD_KEYS.some(key => latest.record.fields[key] !== record.fields[key])) {
          setStale(true); setError("The saved details changed. Reload them before continuing.");
          return;
        }
        setRecord(latest.record); onChange(latest.record);
      } catch {
        setStale(true); setError("Could not load the latest saved details. Reload them before continuing.");
      }
    } finally { setBusy(null); }
  }, [record, stale, onChange]);
  // Wait for config, but leave the details alone once the user starts organizing.
  // The ref also keeps React's development double-run from sending a capture twice.
  useEffect(() => {
    if (dirty || record.method !== null) readStarted.current = true;
    if (!readOnOpen || !config?.ai_enabled || busy || stale || readStarted.current) return;
    void extract();
  }, [readOnOpen, config?.ai_enabled, dirty, record.method, busy, stale, extract]);
  async function remove() {
    setBusy("delete"); setError("");
    try { await api<void>(`/api/recommendations/${record.id}`, { method: "DELETE" }); onDelete(record.id); }
    catch (error) { setError(errorMessage(error)); setBusy(null); }
  }
  return <Modal title={record.fields.item || "Organize your recommendation"} onClose={onClose} busy={!!busy} wide>
    <div className="detail-meta"><span className="saved-state"><Check size={14} />Original saved</span>{record.is_sample && <span className="sample-label">Synthetic sample</span>}<span>Saved {new Date(record.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>{record.method === "ai" && record.status === "ready" && <span className="ai-filled"><Sparkles size={13} />Filled in by AI. Check the details.</span>}</div>
    <div className="detail-grid">
      <section className="source-panel" aria-labelledby="source-heading">
        <h3 id="source-heading">{record.source.kind === "image" ? <ImageIcon size={18} /> : <FileText size={18} />}Original source</h3>
        {record.source.image_url && <><a className="source-image-link" href={record.source.image_url} target="_blank" rel="noreferrer" aria-label="Open original screenshot in a new tab"><img src={record.source.image_url} alt="Original recommendation screenshot" className="source-image" /></a><a className="text-link source-open" href={record.source.image_url} target="_blank" rel="noreferrer">Open original screenshot <ExternalLink size={14} /></a></>}
        {record.source.original_note && <blockquote className="original-note">{record.source.original_note}</blockquote>}
        <p className="source-caption">Kept exactly as you saved it. Edit the details alongside it, never the original.</p>
      </section>
      <form className="details-form" onSubmit={save}>
        <div className="details-title"><h3><PencilLine size={18} />Details to remember</h3>{record.status !== "ready" && <span className="review-label">Needs review</span>}</div>
        <p className="details-help">Keep one recommendation per record. Leave anything you don’t know blank.</p>
        {config?.ai_enabled ? <div className="extraction-controls"><button type="button" className="button button-subtle" disabled={!!busy || dirty || stale || record.method === "manual"} onClick={extract}><Sparkles size={16} />{busy === "extract" ? "Reading the original…" : "Extract from original"}</button><span>{stale ? "Reload the latest details before continuing." : record.method === "manual" ? "Your manual edits are preserved." : dirty ? "Save your edits before continuing." : "Sends this note or screenshot to the AI provider. Review every suggestion."}</span></div> : <p className="manual-mode"><PencilLine size={14} />Manual organization · Add the details below.</p>}
        {record.candidates.length > 0 && <div className="candidates"><strong>Choose a recommendation to organize</strong>{record.candidates.map((candidate, index) => <button type="button" className="candidate" key={index} disabled={!!busy} onClick={() => { setFields(candidate.fields); setDirty(true); setMessage("Suggestion selected. Check the fields, then save to confirm."); }}><span>{candidate.fields.item || "Unnamed recommendation"}</span><small>{candidate.positive ? "Recommendation" : "Not clearly positive — review first"}</small><p>{candidate.evidence}</p></button>)}</div>}
        {FIELD_KEYS.map(key => <div className="field" key={key}><label htmlFor={`field-${key}`}>{labels[key]}{key === "item" && <span className="required-label">Required</span>}</label>{key === "reason" ? <textarea id={`field-${key}`} value={fields[key] ?? ""} maxLength={2000} rows={3} disabled={!!busy} placeholder={placeholders[key]} onChange={event => { setFields({ ...fields, [key]: event.target.value || null }); setDirty(true); setMessage(""); }} /> : <input id={`field-${key}`} value={fields[key] ?? ""} maxLength={200} required={key === "item"} disabled={!!busy} placeholder={placeholders[key]} onChange={event => { setFields({ ...fields, [key]: event.target.value || null }); setDirty(true); setMessage(""); }} />}</div>)}
        {error && <div className="error-message" role="alert">{error}{stale && <button type="button" className="text-link" onClick={reload} disabled={!!busy}>Reload latest details (replaces unsaved edits)</button>}</div>}
        {message && <p className="success-message" role="status"><Check size={16} />{message}</p>}
        <button className="button button-primary save-details" type="submit" disabled={!!busy || !fields.item?.trim() || stale}>{busy === "save" ? <><LoaderCircle size={17} className="spin" />Saving…</> : "Save details"}</button>
      </form>
    </div>
    <footer className="record-footer">{confirmDelete ? <div className="delete-confirm"><p>Delete this recommendation and its original? This cannot be undone.</p><div><button className="button button-secondary" type="button" disabled={!!busy} onClick={() => setConfirmDelete(false)}>Keep it</button><button className="button button-danger" type="button" disabled={!!busy} onClick={remove}>{busy === "delete" ? "Deleting…" : "Delete permanently"}</button></div>{error && <p className="error-message" role="alert">{error}</p>}</div> : <><button className="delete-link" type="button" disabled={!!busy} onClick={() => setConfirmDelete(true)}><Trash2 size={16} />Delete recommendation</button><button className="button button-secondary" type="button" disabled={!!busy} onClick={onClose}>Done</button></>}</footer>
  </Modal>;
}
