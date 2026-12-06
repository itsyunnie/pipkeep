"use client";
import { useState } from "react";
import { api, errorMessage } from "./api";
export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    setBusy(true); setError("");
    try { await api("/api/auth/signout", { method: "POST" }); window.location.replace("/login"); }
    catch (error) { setError(errorMessage(error)); setBusy(false); }
  }
  return <div className="signout"><button type="button" className="text-link" onClick={signOut} disabled={busy}>{busy ? "Signing out…" : "Sign out"}</button>{error && <span role="alert">{error}</span>}</div>;
}
