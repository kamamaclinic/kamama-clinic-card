-- Admin-only, read-only, consistent snapshot of all card business tables.
CREATE OR REPLACE FUNCTION public.export_card_backup()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $backup$
BEGIN
  IF auth.uid() IS DISTINCT FROM '3903aa50-e4db-4165-b673-3a61803f13c7'::uuid THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501';
  END IF;
  IF (SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r')<>5 THEN
    RAISE EXCEPTION 'Backup schema changed; update the exporter before continuing';
  END IF;
  RETURN (
WITH table_metadata AS (
 SELECT c.relname AS name,c.relrowsecurity AS rls,c.relforcerowsecurity AS force_rls,
   (SELECT jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'not_null',a.attnotnull,'identity',a.attidentity,'generated',a.attgenerated,'default',pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum)
    FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS columns,
   (SELECT coalesce(jsonb_agg(jsonb_build_object('role',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'privilege',x.privilege_type,'grantable',x.is_grantable)),'[]'::jsonb) FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x) AS grants
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'
)
SELECT jsonb_build_object(
 'format','kamama-card-business-backup-v1','project_ref','dvtychdkydveszeqnesz','snapshot_at',now(),'database_version',current_setting('server_version'),
 'data',jsonb_build_object(
  'clients',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]'::jsonb) FROM public.clients t),
  'transactions',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]'::jsonb) FROM public.transactions t),
  'gift_vouchers',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]'::jsonb) FROM public.gift_vouchers t),
  'notification_settings',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]'::jsonb) FROM public.notification_settings t),
  'notification_log',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]'::jsonb) FROM public.notification_log t)
 ),
 'schema',jsonb_build_object(
  'tables',(SELECT jsonb_agg(to_jsonb(m) ORDER BY name) FROM table_metadata m),
  'constraints',(SELECT coalesce(jsonb_agg(jsonb_build_object('table',c.conrelid::regclass::text,'name',c.conname,'type',c.contype,'definition',pg_get_constraintdef(c.oid,true)) ORDER BY c.conname),'[]'::jsonb) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public'),
  'indexes',(SELECT coalesce(jsonb_agg(jsonb_build_object('table',i.tablename,'name',i.indexname,'definition',i.indexdef) ORDER BY i.indexname),'[]'::jsonb) FROM pg_indexes i WHERE schemaname='public'),
  'sequences',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',sequencename,'type',data_type,'start',start_value::text,'min',min_value::text,'max',max_value::text,'increment',increment_by::text,'cycle',cycle,'cache',cache_size::text,'last_value',last_value::text)),'[]'::jsonb) FROM pg_sequences WHERE schemaname='public'),
  'functions',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',p.proname,'identity_arguments',pg_get_function_identity_arguments(p.oid),'definition',pg_get_functiondef(p.oid),'grants',(SELECT coalesce(jsonb_agg(jsonb_build_object('role',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'privilege',x.privilege_type,'grantable',x.is_grantable)),'[]'::jsonb) FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x)) ORDER BY p.proname),'[]'::jsonb) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f' AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')),
  'policies',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY tablename,policyname),'[]'::jsonb) FROM pg_policies p WHERE schemaname='public'),
  'triggers',(SELECT coalesce(jsonb_agg(jsonb_build_object('table',t.tgrelid::regclass::text,'name',t.tgname,'definition',pg_get_triggerdef(t.oid,true))),'[]'::jsonb) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT t.tgisinternal),
  'extensions',(SELECT jsonb_agg(jsonb_build_object('name',e.extname,'schema',n.nspname,'version',e.extversion)) FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace)
 ),
 'storage',jsonb_build_object('buckets',(SELECT count(*) FROM storage.buckets),'objects',(SELECT count(*) FROM storage.objects)),
 'excluded',jsonb_build_array('Supabase Auth passwords and sessions','server environment secrets','Supabase managed internal schemas','external Google Calendar data')
) AS snapshot
  );
END;
$backup$;
REVOKE ALL ON FUNCTION public.export_card_backup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.export_card_backup() TO authenticated;
COMMENT ON FUNCTION public.export_card_backup() IS 'Read-only business backup; owner authorization and existing RLS apply. No restore or writes.';
NOTIFY pgrst, 'reload schema';
