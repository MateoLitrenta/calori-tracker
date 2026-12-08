import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const sql = readFileSync(new URL('../supabase/proposals/consumer-requests/001_intake.sql', import.meta.url), 'utf8');
const ownerCase = {
  request_id: '1a52e59e-640a-4f10-a08e-0d0a12345678',
  case_ref: 'CAL-1A52E59E640A4F10',
};
async function withRole(db, role, action) {
  await db.exec('set role ' + role);
  try { return await action(); }
  finally { await db.exec('reset role'); }
}

test('support intake restricts PII and writes to service role; no anonymous or authenticated access', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(sql);
  const rls = await db.query("select relrowsecurity from pg_class where oid='public.consumer_requests'::regclass");
  assert.equal(rls.rows[0].relrowsecurity, true);
  for (const role of ['anon','authenticated']) {
    await withRole(db,role,async () => {
      await assert.rejects(db.query('select * from public.consumer_requests'));
      await assert.rejects(db.query(
        "insert into public.consumer_requests(request_id,case_ref,category,contact_email) values ('1a52e59e-640a-4f10-a08e-0d0a12345678','TEST','withdrawal','test@example.com')"
      ));
    });
  }
  await withRole(db,'service_role',async () => {
    const inserted = await db.query(
      'insert into public.consumer_requests(request_id,case_ref,category,contact_email) values ($1,$2,$3,$4) returning status',
      [ownerCase.request_id,ownerCase.case_ref,'withdrawal','test@example.com']);
    assert.equal(inserted.rows[0].status,'received');
    const rows = await db.query('select category, contact_email, case_ref from public.consumer_requests');
    assert.deepEqual(rows.rows[0], {
      category:'withdrawal',contact_email:'test@example.com',case_ref:ownerCase.case_ref,
    });
    await db.query('update public.consumer_requests set ack_sent_at=now() where request_id=$1',[ownerCase.request_id]);
  });
  const count=await db.query('select count(*)::int as n from public.consumer_requests');
  assert.equal(count.rows[0].n,1);
});

test('database prevents invalid case types, missing contact, duplicated case numbers', async t => {
  const db=new PGlite();
  t.after(() => db.close());
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(sql);
  await db.query(
    'insert into public.consumer_requests(request_id,case_ref,category,contact_email) values ($1,$2,$3,$4)',
    [ownerCase.request_id,ownerCase.case_ref,'cancellation','buyer@example.com']);
  await assert.rejects(db.query(
    "insert into public.consumer_requests(request_id,case_ref,category,contact_email) values (gen_random_uuid(),'CAL-OTHER','refund_payment','buyer@example.com')"));
  await assert.rejects(db.query(
    'insert into public.consumer_requests(request_id,case_ref,category,contact_email) values (gen_random_uuid(),$1,$2,$3)',
    [ownerCase.case_ref,'withdrawal','other@example.com']));
  await assert.rejects(db.query(
    "insert into public.consumer_requests(request_id,case_ref,category,contact_email) values (gen_random_uuid(),'CAL-SHORT','withdrawal','x')"));
  const results=await db.query('select count(*)::int as n from public.consumer_requests');
  assert.equal(results.rows[0].n,1);
});
