-- Local rehearsal only, after commercial-v7-a/002. No plan or limit changes.
begin;
alter table commercial_private.ai_operations add column interpreted_at timestamptz;
create function public.claim_dictation_turn(p_user_id uuid, p_operation_id uuid, p_analysis_days integer, p_requires_goals boolean)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  caps jsonb;
  at_time timestamptz;
begin
  perform commercial_private.require_fresh_snapshot();
  perform commercial_private.lock_owner(p_user_id);
  at_time := commercial_private.quota_now();
  caps := commercial_private.resolve_entitlements(p_user_id)->'capabilities';
  if commercial_private.is_enabled() is distinct from true
     or (caps->>'coach')::boolean is distinct from true
     or (caps->>'dictation')::boolean is distinct from true
     or (p_requires_goals and (caps->>'goals')::boolean is distinct from true)
     or (p_analysis_days is not null and (caps->'analysisDays' @> pg_catalog.jsonb_build_array(p_analysis_days)) is distinct from true)
  then return jsonb_build_object('outcome','feature_unavailable'); end if;

  -- One edited text continuation per successfully delivered transcript.
  update commercial_private.ai_operations set interpreted_at = at_time
  where user_id = p_user_id and operation_id = p_operation_id
    and operation = 'transcribe' and modality = 'audio' and state = 'consumed'
    and interpreted_at is null and settled_at between at_time - interval '30 minutes' and at_time;
  if found then return jsonb_build_object('outcome','claimed'); end if;
  return jsonb_build_object('outcome','duplicate');
end;
$$;
revoke all on function public.claim_dictation_turn(uuid, uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.claim_dictation_turn(uuid, uuid, integer, boolean) to service_role;
commit;
