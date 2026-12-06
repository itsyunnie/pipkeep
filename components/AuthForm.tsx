"use client";

import { useState, type FormEvent } from "react";
import { Bookmark, LoaderCircle } from "lucide-react";
import { api, errorMessage, jsonBody } from "./api";

export function AuthForm() {
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setConfirmation(false);
    try {
      const result = await api<{ confirmation_required: boolean }>(`/api/auth/${signup ? "signup" : "signin"}`, { method: "POST", ...jsonBody({ email: email.trim(), password }) });
      if (result.confirmation_required) { setConfirmation(true); setPassword(""); }
      else window.location.assign("/");
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell"><div className="auth-card">
    <a href="/" className="brand auth-brand" aria-label="Pipkeep home"><Bookmark aria-hidden="true" /><span>pipkeep<span className="brand-dot">.</span></span></a>
    <h1>{signup ? "Make a little room for good places." : "Good to have you back."}</h1>
    <p className="auth-intro">{signup ? "Create an account to keep your recommendations together." : "Sign in to open your recommendation library."}</p>
    <form onSubmit={submit} aria-busy={busy}>
      <div className="field"><label htmlFor="auth-email">Email</label><input id="auth-email" type="email" name="email" autoComplete="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} disabled={busy} /></div>
      <div className="field"><label htmlFor="auth-password">Password</label><input id="auth-password" type="password" name="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={8} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} disabled={busy} aria-describedby={signup ? "password-hint" : undefined} />{signup && <p id="password-hint" className="field-hint">Use at least 8 characters.</p>}</div>
      {error && <p className="error-message" role="alert">{error}</p>}
      {confirmation && <p className="success-message" role="status">Check your email to confirm your account, then come back to sign in.</p>}
      <button className="button button-primary auth-submit" type="submit" disabled={busy}>{busy && <LoaderCircle size={17} className="spin" aria-hidden="true" />}{busy ? "Please wait…" : signup ? "Create account" : "Sign in"}</button>
    </form>
    <p className="auth-switch">{signup ? "Already have an account?" : "New to Pipkeep?"} <button type="button" className="text-link" disabled={busy} onClick={() => { setSignup(!signup); setError(""); setConfirmation(false); }}>{signup ? "Sign in instead" : "Create an account"}</button></p>
  </div></main>;
}
