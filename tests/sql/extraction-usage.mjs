import { PGlite } from '@electric-sql/pglite';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const directory = mkdtempSync(join(tmpdir(), 'pipkeep-usage-sql-'));
let db = new PGlite(directory), checks = 0;
const yes = value => { assert.ok(value); checks++; };
const rejected = async (sql, code) => {
  try { await db.query(sql); assert.fail('SQL unexpectedly succeeded'); }
  catch (error) { assert.equal(error.code, code); checks++; }
};
const claim = async (limit = 20) => (await db.query('select public.claim_extraction($1) as allowed', [limit])).rows[0].allowed;
const signIn = async id => { await db.exec(`set role authenticated; set "request.jwt.claim.sub"='${id}';`); };
const migrations = (process.argv[2] || new URL('../../supabase/migrations/', import.meta.url).pathname).replace(/\/?$/, '/');

try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key); insert into auth.users values ('${owner}'),('${other}');
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public, auth to anon, authenticated;`);
  await db.exec(readFileSync(migrations + '20261204010000_extraction_usage.sql', 'utf8'));
  // A previous UTC day's exhausted allowance must not block today's first claim.
  await db.query(`insert into public.extraction_usage values ($1, (now() at time zone 'UTC')::date - 1, 100)`, [owner]);
  await signIn(owner);
  const role = (await db.query('select rolsuper, rolbypassrls from pg_roles where rolname=current_user')).rows[0];
  yes(!role.rolsuper && !role.rolbypassrls);
  yes(await claim());
  yes((await db.query('select calls from public.extraction_usage where usage_day=(now() at time zone \'UTC\')::date')).rows[0].calls === 1);
  const answers = await Promise.all(Array.from({ length: 39 }, () => claim()));
  yes(answers.filter(Boolean).length === 19);
  yes((await db.query('select calls from public.extraction_usage where usage_day=(now() at time zone \'UTC\')::date')).rows[0].calls === 20);
  yes(!await claim());
  await rejected('update public.extraction_usage set calls=1', '42501');
  await rejected('delete from public.extraction_usage', '42501');
  await rejected(`insert into public.extraction_usage values ('${other}',current_date,1)`, '42501');
  for (const value of ['0', '101', 'null']) await rejected(`select public.claim_extraction(${value})`, '22023');
  // A direct call with a higher threshold can only consume more of the caller's allowance.
  yes(await claim(100));
  yes(!await claim(20));
  await db.close(); db = new PGlite(directory); await signIn(owner);
  yes(!await claim(20)); // Counter survives closing and reopening the database.
  await signIn(other);
  yes((await db.query('select * from public.extraction_usage')).rows.length === 0);
  yes(await claim(1)); yes(!await claim(1));
  yes((await db.query('select owner_id,calls from public.extraction_usage')).rows.every(row => row.owner_id === other && row.calls === 1));
  await db.exec('set "request.jwt.claim.sub"=\'\';');
  await rejected('select public.claim_extraction(20)', '42501');
  await db.exec('reset role; set role anon;');
  await rejected('select public.claim_extraction(20)', '42501');
  await rejected('select * from public.extraction_usage', '42501');
  console.log(`PASS ${checks} extraction quota/RLS checks. Local PGlite queues requests on one connection; this is not a hosted multi-connection load test.`);
} finally {
  await db.close(); rmSync(directory, { recursive: true, force: true });
}
