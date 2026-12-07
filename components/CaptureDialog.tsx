"use client";

import { useRef, useState, type FormEvent } from "react";
import { Check, FileText, ImagePlus, LoaderCircle, Upload, X } from "lucide-react";
import type { Recommendation } from "@/lib/types";
import { Modal } from "./Modal";
import { api, errorMessage, jsonBody } from "./api";
import { prepareCloudUpload, uploadCloudImage, type UploadTicket } from "./cloud-upload";

export function CaptureDialog({ onClose, onSaved, cloud = false, aiEnabled }: { onClose: () => void; onSaved: (record: Recommendation) => void; cloud?: boolean; aiEnabled?: boolean }) {
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const captureId = useRef(crypto.randomUUID());
  const fileInput = useRef<HTMLInputElement>(null);
  const upload = useRef<{ file: File; ticket: UploadTicket } | null>(null);
  function chooseFile(candidate: File | undefined) {
    setError("");
    if (!candidate) return;
    if (!["image/png", "image/jpeg"].includes(candidate.type)) { setError("Choose a JPG or PNG screenshot."); return; }
    if (candidate.size > 10 * 1024 * 1024) { setError("This screenshot is too large. Choose one smaller than 10 MB."); return; }
    setFile(candidate);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!note.trim() && !file) { setError("Paste a recommendation or attach a screenshot first."); return; }
    setBusy(true); setError("");
    const data = new FormData();
    data.set("capture_id", captureId.current);
    if (note.trim()) data.set("note", note.trim());
    if (file) data.set("image", file);
    try {
      let request: RequestInit = { method: "POST", body: data };
      if (cloud && file) {
        if (upload.current?.file !== file || upload.current.ticket.expired) upload.current = { file, ticket: await prepareCloudUpload(file, captureId.current) };
        await uploadCloudImage(file, upload.current.ticket);
        request = { method: "POST", ...jsonBody({ capture_id: captureId.current, note: note.trim() || undefined, uploaded_image: { path: upload.current.ticket.path, mimeType: file.type, filename: file.name } }) };
      }
      const { record } = await api<{ record: Recommendation }>("/api/recommendations", request);
      onSaved(record);
    }
    catch (error) { setError(errorMessage(error)); setBusy(false); }
  }
  return <Modal title="Add recommendation" onClose={onClose} busy={busy}>
    <form onSubmit={submit} className="capture-form">
      <p className="dialog-intro">Start with what they sent you. You can organize the details after it’s safely saved.</p>
      <label className="field-label" htmlFor="capture-note"><FileText size={17} aria-hidden="true" />Original note</label>
      <textarea id="capture-note" name="note" autoFocus rows={7} maxLength={12000} value={note} onChange={event => setNote(event.target.value)} disabled={busy} placeholder="Maya said the little noodle place on University Ave is great for a quick lunch…" />
      <div className="field-hint">Paste the original recommendation. Keep names and context if you have them.</div>
      <div className="capture-divider"><span>or add a screenshot</span></div>
      <input ref={fileInput} className="sr-only" type="file" accept="image/png,image/jpeg" id="capture-image" disabled={busy} onChange={event => chooseFile(event.target.files?.[0])} />
      {file ? <div className="attached-file"><ImagePlus size={23} /><div><strong>{file.name}</strong><span>{(file.size / 1024).toFixed(0)} KB · Ready to save</span></div><button type="button" className="icon-button" aria-label="Remove screenshot" disabled={busy} onClick={() => { setFile(null); if (fileInput.current) fileInput.current.value = ""; }}><X size={18} /></button></div> :
        <button className="upload-zone" type="button" disabled={busy} onClick={() => fileInput.current?.click()} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); chooseFile(event.dataTransfer.files[0]); }}><Upload size={23} /><strong>Choose a screenshot</strong><span>JPG or PNG, up to 10 MB · You can also drop it here</span></button>}
      <p className="source-assurance"><Check size={16} aria-hidden="true" />The original is saved first and stays with your recommendation.</p>
      {aiEnabled !== false && <p className="field-hint">{aiEnabled ? "After saving, your note or screenshot is sent to the AI provider to read the details." : "If AI extraction is enabled, your note and screenshot are sent to the AI provider to read the details."}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      <footer className="dialog-actions"><button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="button button-primary" type="submit" disabled={busy || (!note.trim() && !file)}>{busy ? <><LoaderCircle size={17} className="spin" />Saving original…</> : "Save original"}</button></footer>
    </form>
  </Modal>;
}
