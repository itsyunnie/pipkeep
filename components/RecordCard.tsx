import { ArrowUpRight, Coffee, FileText, Image as ImageIcon, MapPin, Trees, Utensils, UserRound } from "lucide-react";
import type { Recommendation, SearchHit } from "@/lib/types";

function CategoryIcon({ category }: { category: string | null }) {
  const word = category?.toLowerCase() ?? "";
  if (/cafe|café|coffee|tea/.test(word)) return <Coffee size={23} />;
  if (/park|walk|outdoor|hike/.test(word)) return <Trees size={23} />;
  if (/restaurant|food|eat|bakery/.test(word)) return <Utensils size={23} />;
  return <MapPin size={23} />;
}

export function RecordCard({ record, hit, onOpen }: { record: Recommendation; hit?: SearchHit; onOpen: () => void }) {
  const ready = record.status === "ready";
  const title = record.fields.item || "A recommendation to organize";
  const note = record.fields.reason || record.source.original_note || "Open the original screenshot to add the details you want to remember.";
  return <button type="button" className={`record-card ${!ready ? "record-unorganized" : ""}`} onClick={onOpen} aria-label={`Open ${title}`}>
    <div className="record-top"><span className={`category-icon category-${(record.fields.category || "place").toLowerCase().replace(/[^a-z]/g, "")}`}><CategoryIcon category={record.fields.category} /></span>
      <div className="record-badges">{record.is_sample && <span className="sample-label">Sample</span>}{!ready && <span className="review-label">Needs review</span>}{hit && <span className={`match-label match-${hit.match}`}>{hit.match === "close" ? "Keyword match" : "Partial match"}</span>}</div><ArrowUpRight className="card-arrow" size={18} aria-hidden="true" /></div>
    <h3>{title}</h3>
    <p className="record-location"><MapPin size={14} aria-hidden="true" />{record.fields.location || "Location not added"}</p>
    <p className="record-note">“{note}”</p>
    <div className="record-bottom"><span className="recommender"><span className="avatar" aria-hidden="true">{record.fields.recommender ? record.fields.recommender.slice(0, 1).toUpperCase() : <UserRound size={14} />}</span>{record.fields.recommender || "Sender not recorded"}</span>
      <span className="source-kind">{record.source.kind === "image" ? <ImageIcon size={14} /> : <FileText size={14} />}{record.source.kind === "image" ? "Screenshot" : "Note"}</span></div>
    {hit && hit.conflicts.length > 0 && <p className="match-detail">{hit.conflicts.join(" · ")}</p>}
  </button>;
}
