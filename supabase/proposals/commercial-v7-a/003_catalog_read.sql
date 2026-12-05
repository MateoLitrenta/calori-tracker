-- Extend the authenticated status contract for the commercial comparison.
-- Apply after 001 and 002. The catalog, quotas and switch are unchanged.
begin;

create function public.get_commercial_status(p_user_id uuid)
returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  entitlements jsonb;
  catalog jsonb;
begin
  if not commercial_private.is_enabled() then
    return pg_catalog.jsonb_build_object('enabled', false);
  end if;

  perform commercial_private.lock_owner(p_user_id);
  entitlements := commercial_private.resolve_entitlements(p_user_id);
  if (entitlements->>'enabled')::boolean is distinct from true then
    return pg_catalog.jsonb_build_object('enabled', false);
  end if;

  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'plan', plan.id,
    'limits', pg_catalog.jsonb_build_object(
      'daily', plan.daily_limit, 'monthly', plan.monthly_limit,
      'photoDaily', plan.photo_daily_limit, 'audioDaily', plan.audio_daily_limit,
      'activeGoals', plan.active_goal_limit),
    'capabilities', pg_catalog.jsonb_build_object(
      'coach', plan.can_coach, 'mealEstimate', plan.can_estimate_meals, 'workoutEstimate', plan.can_estimate_workouts,
      'dictation', plan.audio_daily_limit > 0, 'analysisDays', plan.analysis_days,
      'planning', plan.planning, 'goals', plan.active_goal_limit > 0)
  ) order by case plan.id when 'free' then 1 when 'pro' then 2 else 3 end)
  into catalog from commercial_private.plans plan;

  return pg_catalog.jsonb_build_object(
    'enabled', true,
    'entitlements', entitlements || pg_catalog.jsonb_build_object('catalog', catalog),
    'usage', public.get_commercial_ai_usage(p_user_id)
  );
end;
$$;

revoke execute on function public.get_commercial_status(uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_commercial_status(uuid) to service_role;
notify pgrst, 'reload schema';
commit;
