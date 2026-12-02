// An in-memory Postgres with Supabase's roles and every migration applied.
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export async function makeDb({ open = true } = {}) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../migrations/');
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  await db.exec(`
create role authenticated; create role anon; create role service_role;
create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true),'')::uuid $$;
create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n,'/') $$;
create publication supabase_realtime;`);
  for (const f of fs.readdirSync(dir).sort()) await db.exec(fs.readFileSync(dir + f, 'utf8'));

  if (open) await db.exec(`update accountant_settings set value = 'true' where key = 'members_open'`);
  return db;
}
