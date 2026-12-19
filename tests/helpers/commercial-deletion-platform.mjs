// Minimal platform contracts for the real 8C deletion SQL on a disposable database.
export async function installDeletionPlatform(exec, { recordsInstalled = false } = {}) {
  await exec(`
    create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,not_after timestamptz);
    create table auth.identities(user_id uuid);
    create table auth.refresh_tokens(user_id text);
    alter table storage.objects add owner uuid, add owner_id text, add archived_at timestamptz,
      add is_versioned boolean default false, add is_delete_marker boolean default false;
    alter table storage.buckets add owner uuid, add owner_id text, add versioning_status text default 'DISABLED';
    create table storage.s3_multipart_uploads(bucket_id text,key text,owner_id text);
    create table storage.s3_multipart_uploads_parts(like storage.s3_multipart_uploads);
  `);
  if (!recordsInstalled) await exec(`
    alter table public.profiles add unique(id,user_id);
    alter table public.daily_logs add unique(id,user_id), add foreign key(profile_id,user_id) references public.profiles(id,user_id);
    alter table public.meals add foreign key(daily_log_id,user_id) references public.daily_logs(id,user_id);
    alter table public.workouts add foreign key(daily_log_id,user_id) references public.daily_logs(id,user_id);
    create schema calori_records_private;
    create table calori_records_private.owner_state(user_id uuid);
    create table calori_records_private.record_operations(user_id uuid);
  `);
  await exec("set calori.account_deletion_setup='empty-synthetic-only';");
}
