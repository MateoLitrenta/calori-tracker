import { readFileSync, readdirSync } from 'node:fs';
import { installDeletionPlatform } from './commercial-deletion-platform.mjs';

function expand(url) {
  return readFileSync(url, 'utf8').replace(/^\\set[^\n]*$/gm, '')
    .replace(/^\\ir (\S+).*$/gm, (_, name) => expand(new URL(name, url)));
}

// Only for disposablePostgres. The legacy hook runs before any new proposal.
export function stagingBaseline({sql}) {
  const root = new URL('../../supabase/proposals/', import.meta.url);
  const apply = name => sql(expand(new URL(name, root)));
  sql('create role anon; create role authenticated; create role service_role bypassrls;');
  sql(expand(new URL('../fixtures/staging-platform-contract.sql', import.meta.url)));
  sql('alter table auth.users add column raw_user_meta_data jsonb, add column email text;');
  apply('staging-v9-1/010_bootstrap.psql');
  apply('security-rls-v9-1/020_upgrade.sql');
  const tx = name => apply('transactional-records-v9-2/' + name + '.sql');
  tx('001_prepare');
  tx('005_meal_macronutrients');
  tx('002_activate');
  apply('mobile-beta-barcode-rate-limit/001_reserve_barcode_quota.sql');
  return {tx,apply,root};
}

export async function installInt1({sql}, legacy = () => {}) {
  const {tx,apply,root} = stagingBaseline({sql});
  legacy(sql);
  tx('006_estimated_macros');
  const files = readdirSync(new URL('commercial-v7-a/',root)).filter(f => /^\d{3}_.*\.sql$/.test(f)).sort();
  if (files.length !== 18 || files.some((f,i)=>Number(f.slice(0,3))!==i+1)) throw Error('Review INT.1 commercial sequence');
  for (const file of files) apply('commercial-v7-a/' + file);
  for (const file of ['ai-reliability/dictation','ia2b/001_personal_targets','ia2c_history','ia2d_memory',
    'onb1_registration','nut2/001_profile_context','nut2/002_history']) apply(file+'.sql');
  // psql opens a fresh session on every call. Keep the synthetic guard in the installation session.
  await installDeletionPlatform(sql, {recordsInstalled:true});
  sql("set calori.account_deletion_setup='empty-synthetic-only';\n"+expand(new URL('account-deletion-8c/001_account_deletion.sql',root)));
  return tx;
}
