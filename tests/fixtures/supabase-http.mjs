// A loopback-only Supabase HTTP fixture. It tests app/SDK wiring, not hosted Auth or RLS.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
const users = new Map(), access = new Map(), refresh = new Map(), rows = new Map();
const objects = new Map(), uploadTokens = new Map(), downloadTokens = new Map();
const userFor = req => users.get(access.get(req.headers.authorization?.replace(/^Bearer /, "")));
const session = account => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = `${Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: account.user.id, exp, aud: "authenticated", role: "authenticated", nonce: randomUUID() })).toString("base64url")}.fixture`;
  const refresh_token = randomUUID(); access.set(token, account.user.email); refresh.set(refresh_token, account.user.email);
  return { access_token: token, refresh_token, expires_at: exp, expires_in: 3600, token_type: "bearer", user: account.user };
};
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:3201");
  const send = (status, value) => { res.writeHead(status, { "content-type": "application/json" }); res.end(value === undefined ? undefined : JSON.stringify(value)); };
  if (url.pathname === "/health") return send(200, { fixture: true });
  if (req.method === "OPTIONS") { res.writeHead(204, { "access-control-allow-origin": "http://127.0.0.1:3200", "access-control-allow-methods": "PUT", "access-control-allow-headers": "content-type,cache-control,x-upsert" }); return res.end(); }
  if (req.method === "PUT" && url.pathname.startsWith("/storage/v1/object/upload/sign/sources/")) {
    res.setHeader("access-control-allow-origin", "http://127.0.0.1:3200");
    const path = decodeURIComponent(url.pathname.split("/sources/")[1]);
    if (uploadTokens.get(url.searchParams.get("token")) !== path) return send(403, { statusCode: "403" });
    if (objects.has(path)) return send(409, { statusCode: "409" });
    const chunks = []; let size = 0;
    for await (const chunk of req) { size += chunk.length; if (size > 10 * 1024 * 1024) return send(413, {}); chunks.push(chunk); }
    objects.set(path, { data: Buffer.concat(chunks), mime: req.headers["content-type"] });
    return send(200, { Key: "sources/" + path, receivedBytes: size });
  }
  if (req.method === "GET" && url.pathname.startsWith("/storage/v1/object/sign/sources/")) {
    const path = decodeURIComponent(url.pathname.split("/sources/")[1]);
    if (downloadTokens.get(url.searchParams.get("token")) !== path || !objects.has(path)) return send(404, {});
    const object = objects.get(path); res.writeHead(200, { "content-type": object.mime, "content-length": object.data.length }); return res.end(object.data);
  }
  let body = {};
  try { let text = ""; for await (const chunk of req) { text += chunk; if (text.length > 2_000_000) throw Error(); } body = text ? JSON.parse(text) : {}; } catch { return send(400, { message: "Invalid fixture request" }); }
  if (url.pathname === "/auth/v1/signup") {
    if (users.has(body.email)) return send(400, { message: "Account exists", code: "user_already_exists" });
    const account = { password: body.password, user: { id: randomUUID(), email: body.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
    users.set(body.email, account);
    return send(200, body.email.startsWith("confirm-") ? { user: account.user } : session(account));
  }
  if (url.pathname === "/auth/v1/token") {
    const account = url.searchParams.get("grant_type") === "refresh_token" ? users.get(refresh.get(body.refresh_token)) : users.get(body.email);
    if (!account || (url.searchParams.get("grant_type") !== "refresh_token" && account.password !== body.password)) return send(400, { message: "Invalid credentials", code: "invalid_credentials" });
    return send(200, session(account));
  }
  if (url.pathname === "/auth/v1/user") { const account = userFor(req); return account ? send(200, { user: account.user }) : send(401, { message: "Invalid token", code: "bad_jwt" }); }
  if (url.pathname === "/auth/v1/logout") { access.delete(req.headers.authorization?.replace(/^Bearer /, "")); return send(204); }
  if (url.pathname.startsWith("/storage/v1/")) {
    const account = userFor(req); if (!account) return send(401, {});
    const path = decodeURIComponent(url.pathname.split("/sources/")[1] || "");
    if (req.method === "GET" && url.pathname.startsWith("/storage/v1/object/info/sources/") && path.startsWith(account.user.id + "/")) return objects.has(path) ? send(200, { name: path }) : send(404, { code: "NoSuchKey", message: "Missing object" });
    if (req.method === "POST" && path.startsWith(account.user.id + "/")) {
      const token = randomUUID();
      if (url.pathname.includes("/upload/sign/")) { uploadTokens.set(token, path); return send(200, { url: `/object/upload/sign/sources/${path}?token=${token}` }); }
      if (url.pathname.includes("/object/sign/") && objects.has(path)) { downloadTokens.set(token, path); return send(200, { signedURL: `/object/sign/sources/${path}?token=${token}` }); }
      return send(404, {});
    }
    if (req.method === "DELETE" && url.pathname === "/storage/v1/object/sources") {
      const removed = [];
      for (const name of body.prefixes || []) if (name.startsWith(account.user.id + "/") && ![...rows.values()].some(row => row.source_path === name && !row.deleted)) { objects.delete(name); removed.push({ name }); }
      return send(200, removed);
    }
    return send(403, {});
  }
  if (url.pathname !== "/rest/v1/recommendations") return send(404, { message: "Fixture endpoint missing" });
  const account = userFor(req); if (!account) return send(401, { message: "Invalid token" });
  const mine = () => [...rows.values()].filter(row => row.owner_id === account.user.id && [...url.searchParams].every(([key, value]) => !value.startsWith("eq.") || String(row[key]) === value.slice(3)));
  const respondRows = items => req.headers.accept?.includes("vnd.pgrst.object") ? (items.length === 1 ? send(200, items[0]) : send(406, { code: "PGRST116", details: "0 rows", message: "No row" })) : send(200, items);
  if (req.method === "GET") return respondRows(mine().reverse());
  if (req.method === "POST") {
    if (body.owner_id !== account.user.id) return send(403, { code: "42501", message: "Wrong owner" });
    if ([...rows.values()].some(row => row.owner_id === account.user.id && row.capture_id === body.capture_id)) return send(409, { code: "23505", message: "Duplicate" });
    const row = { deleted: false, source_path: null, mime_type: null, ...body, id: randomUUID(), seq: rows.size + 1, lease_token: null, lease_expires_at: null }; rows.set(row.id, row); return respondRows([row]);
  }
  if (req.method === "PATCH") { const items = mine(); items.forEach(row => Object.assign(row, body)); return respondRows(items); }
  if (req.method === "DELETE") { mine().forEach(row => rows.delete(row.id)); return send(204); }
  return send(405);
});
server.listen(3201, "127.0.0.1");
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.close(() => process.exit(0)));
