import { NextResponse } from "next/server";
import { guard } from "@/lib/http";
import { getRequestStore } from "@/lib/request-store";
import { candidateSaveSchema } from "@/lib/validation";
import { saveAdditionalCandidate } from "@/lib/candidates";

export const runtime = "nodejs";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return guard(request, async owner => {
    const body = candidateSaveSchema.parse(await request.json());
    const record = await saveAdditionalCandidate(await getRequestStore(owner), (await context.params).id, body.revision, body.candidate_index);
    return NextResponse.json({ record }, { status: 201 });
  });
}
