export const FIELD_KEYS = ["item", "recommender", "location", "category", "reason"] as const;
export type FieldKey = typeof FIELD_KEYS[number];
export type Fields = Record<FieldKey, string | null>;
export type Candidate = { fields: Fields; positive: boolean; evidence: string };
export type Recommendation = {
  id: string; capture_id: string; revision: number;
  status: "saved" | "processing" | "needs_review" | "ready" | "failed";
  index_status: "not_eligible" | "ready";
  fields: Fields;
  source: { kind: "note" | "image"; original_note: string | null; image_url: string | null; filename: string | null };
  created_at: string; updated_at: string;
  method: "manual" | "ai" | null;
  error: string | null;
  candidates: Candidate[];
  is_sample: boolean;
};
export type SearchHit = { record: Recommendation; match: "close" | "partial"; matched_terms: string[]; conflicts: string[] };
export type SearchResponse = { outcome: "close" | "partial" | "none" | "unavailable"; results: SearchHit[]; degraded: boolean; search_mode: "keyword" | "hybrid" };
export type AppConfig = { mode: "local" | "cloud"; ai_enabled: boolean; search_mode: "keyword" | "hybrid"; storage: "sqlite" | "supabase" };
export const emptyFields = (): Fields => ({ item: null, recommender: null, location: null, category: null, reason: null });
// The single user of a local library. Records saved before owners existed belong to this user.
export const LOCAL_OWNER = "local";
