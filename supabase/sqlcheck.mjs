import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222'
await db.exec(`create role anon;create role authenticated; create schema auth;create table auth.users(id uuid primary key);insert into auth.users values ('${a}'),('${b}');create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid',true)::uuid $$;grant usage on schema auth to authenticated;`)
const sql=fs.readFileSync(new URL('./001_sync.sql',import.meta.url),'utf8')
await db.exec(sql);await db.exec(sql)
const apply=async(rev,title)=>db.query("select public.rustyday_apply($1::jsonb)",[JSON.stringify([{id:'t1',rev,title}])])
const read=async()=> (await db.query('select payload from public.rustyday_records')).rows
await db.exec("set role authenticated;set test.uid='"+a+"'")
await apply(2,'two');await apply(1,'one')
assert.equal((await read())[0].payload.title,'two')
await db.exec("set test.uid='"+b+"'")
assert.equal((await read()).length,0)
await apply(3,'B')
assert.equal((await read())[0].payload.title,'B')
await db.exec("set test.uid='"+a+"'")
assert.equal((await read())[0].payload.title,'two')
console.log('Migration, replay, newer version, owner boundaries passed with auth test fixture.')
await db.exec(`reset role;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);
create table storage.objects(id serial primary key,bucket_id text,name text);
create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
grant usage on schema storage to authenticated;
grant select,insert,delete on storage.objects to authenticated;
grant usage on sequence storage.objects_id_seq to authenticated;
alter table storage.objects enable row level security;`)
const library=fs.readFileSync(new URL('./002_library.sql',import.meta.url),'utf8')
await db.exec(library);await db.exec(library)
await db.exec("set role authenticated; set test.uid='"+a+"'")
const place=(owner)=>db.query("insert into storage.objects(bucket_id,name) values ('rustyday-library',$1)",[owner+'/sample'])
const objects=async()=> (await db.query('select name from storage.objects')).rows
await place(a)
await assert.rejects(()=>place(b))
await db.exec("set test.uid='"+b+"'")
assert.equal((await objects()).length,0)
await db.exec("delete from storage.objects")
await db.exec("set test.uid='"+a+"'")
assert.equal((await objects()).length,1)
await db.exec("delete from storage.objects")
assert.equal((await objects()).length,0)
console.log('Mock private storage owner read, write, delete and replay passed.')
await db.exec('reset role')
const coordination=fs.readFileSync(new URL('./003_coordination.sql',import.meta.url),'utf8')
await db.exec(coordination); await db.exec(coordination)
await db.exec("set role authenticated; set test.uid='"+a+"'")
const until=Date.now()+3600000
const claim=async(key,rev=1,expiry=until+5000)=>(await db.query('select public.rustyday_try_claim($1,$2,$3) as ok',[key,new Date(expiry).toISOString(),rev])).rows[0].ok
const put=async(id,rev,extra={})=>db.query('select public.rustyday_apply($1::jsonb)',[JSON.stringify([{id,kind:'request',rev,expires:until,...extra}])])
await put('pending',1)
await put('stale',2)
await put('cancelled',3,{del:true})
await put('expired',1,{expires:Date.now()-10000})
await put('complete',1,{done:true})
for(const [id,ver] of [['stale',1],['cancelled',3],['expired',1],['complete',1],['missing',1]])assert.equal(await claim('job:'+id,ver),false)
assert.equal(await claim('job:pending',1,Date.now()+1000),false)
assert.equal(await claim('job:pending'),true)
assert.equal(await claim('job:pending'),false)
assert.equal(await claim('notice:a'),true)
assert.equal(await claim('notice:a'),false)
await assert.rejects(()=>db.query('select * from public.rustyday_claims'))
await db.exec("set test.uid='"+b+"'")
assert.equal(await claim('notice:a'),true)
assert.equal(await claim('job:pending'),false)
console.log('Two owners, duplicate alerts and queue dispatch, stale revision, withdrawn, completed and expired jobs passed.')
await db.exec('reset role')
const finalGuard=fs.readFileSync(new URL('./004_terminal.sql',import.meta.url),'utf8')
await db.exec(finalGuard);await db.exec(finalGuard)
await db.exec("set role authenticated;set test.uid='"+a+"'")
await put('complete',30,{done:false})
await put('cancelled',40,{del:false})
await put('notice:demo',3,{kind:'notice',done:true})
await put('notice:demo',4,{kind:'notice',done:false})
const all=(await read()).map(x=>x.payload)
assert.equal(all.find(i=>i.id==='notice:demo').done,true)
assert.equal(all.find(i=>i.id==='complete').done,true)
assert.equal(all.find(i=>i.id==='cancelled').del,true)
console.log('Offline replay preserves dismissed, withdrawn and completed records.')
await db.exec('reset role')
for(const file of ['005_library_scope.sql','006_dashboard.sql']){
 const source=fs.readFileSync(new URL('./'+file,import.meta.url),'utf8')
 await db.exec(source);await db.exec(source)
}
await db.exec("create policy permissive on storage.objects for select to authenticated using(true);set role authenticated;set test.uid='"+a+"'")
assert.equal((await objects()).every(row=>row.name.startsWith(a+'/')),true)
const delta=async(owner,seen={})=>(await db.query("select public.rustyday_delta($1,$2::jsonb,array['notice']) as diff",[owner,JSON.stringify(seen)])).rows[0].diff
await assert.rejects(()=>delta(b))
assert.equal((await delta(a)).items.length,1)
assert.equal((await delta(a,{'notice:demo':[100,'',0]})).items[0].done,true)
assert.equal(await delta(a,{'notice:demo':[3,'',1]}),null)
assert.equal((await delta(a,{'notice:demo':[3,'',2]})).wanted['notice:demo'],3)
assert.equal(Object.keys((await delta(a,Object.fromEntries(Array.from({length:150},(_,n)=>['n'+n,[1,'',0]])))).wanted).length,100)
console.log('Restrictive storage policy, native pagination, no-change reads, owner mismatch and dismissal passed.')
await db.close()
