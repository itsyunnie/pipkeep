import { LOCAL_OWNER } from "./types";

// Who is making this request. The local build has one user and no sign-in.
// Sign-in (issue #25) replaces this with the session's user ID, and a 401 when there is none.
export async function currentOwner(request:Request):Promise<string>{void request;return LOCAL_OWNER;}
