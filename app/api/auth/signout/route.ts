import { authAction } from "@/lib/auth-actions";
export const runtime = "nodejs";
export async function POST(request: Request) { return authAction(request, "signout"); }
