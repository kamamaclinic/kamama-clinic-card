#!/usr/bin/env python3
"""Validate an exported card backup and prepare a non-destructive offline restore kit.
This tool writes files only. It never connects to a database or restores production.
"""
import argparse, hashlib, json, pathlib, zipfile

TABLES = {'clients','transactions','gift_vouchers','notification_settings','notification_log'}
def ident(value):
    return '"' + value.replace('"','""') + '"'
def literal(value):
    return "'" + value.replace("'", "''") + "'"
def qualified(name):
    return 'public.' + ident(name.removeprefix('public.'))
def validate(snapshot):
    if snapshot.get('format') != 'kamama-card-business-backup-v1':
        raise ValueError('Unsupported backup format')
    if set(snapshot['data']) != TABLES or {t['name'] for t in snapshot['schema']['tables']} != TABLES:
        raise ValueError('Incomplete business table coverage')
    for name, rows in snapshot['data'].items():
        if len({r['id'] for r in rows}) != len(rows):
            raise ValueError('Duplicate record IDs in ' + name)
    ids={r['id'] for r in snapshot['data']['clients']}
    if any(r['client_id'] and r['client_id'] not in ids for r in snapshot['data']['transactions']):
        raise ValueError('Transaction references a missing client')
    if snapshot.get('storage',{}).get('objects',0):
        raise ValueError('Storage files require a separate file backup')

def prepare(snapshot, output):
    validate(snapshot); output.mkdir(parents=True,exist_ok=True)
    (output/'snapshot.json').write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    schema=snapshot['schema']; tables=sorted(schema['tables'],key=lambda t:t['name'])
    guard="DO $guard$ BEGIN IF EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r') THEN RAISE EXCEPTION 'Restore target must be an empty isolated database'; END IF; END; $guard$;"
    ddl=['-- Reconstruct business schema in a NEW, EMPTY Supabase project only. Auth/server settings are not included.',
         'BEGIN;', 'SET LOCAL search_path=public,extensions,pg_catalog;', guard,
         'CREATE SCHEMA IF NOT EXISTS extensions;', 'CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;']
    for seq in schema['sequences']:
        ddl.append(f"CREATE SEQUENCE {qualified(seq['name'])} AS {seq['type']} INCREMENT BY {seq['increment']} MINVALUE {seq['min']} MAXVALUE {seq['max']} START WITH {seq['start']} CACHE {seq['cache']} {'CYCLE' if seq['cycle'] else 'NO CYCLE'};")
    for table in tables:
        columns=[]
        for col in table['columns']:
            if col['identity'] or col['generated']:
                raise ValueError('Generated columns require a reviewed restore strategy')
            definition=ident(col['name'])+' '+col['type']
            if col['default'] is not None: definition+=' DEFAULT '+col['default']
            if col['not_null']: definition+=' NOT NULL'
            columns.append(definition)
        ddl.append(f"CREATE TABLE {qualified(table['name'])} ("+',\n'.join(columns)+');')
    for constraint in sorted(schema['constraints'],key=lambda c:c['type']=='f'):
        ddl.append(f"ALTER TABLE {qualified(constraint['table'])} ADD CONSTRAINT {ident(constraint['name'])} {constraint['definition']};")
    constraint_names={c['name'] for c in schema['constraints']}
    for index in schema['indexes']:
        if index['name'] not in constraint_names: ddl.append(index['definition']+';')
    for function in schema['functions']:
        ddl.append(function['definition'].rstrip().rstrip(';')+';')
        signature=qualified(function['name'])+'('+function['identity_arguments']+')'
        ddl.append(f'REVOKE ALL ON FUNCTION {signature} FROM PUBLIC,anon,authenticated,service_role;')
        for grant in function['grants']:
            role='PUBLIC' if grant['role']=='PUBLIC' else ident(grant['role'])
            ddl.append(f"GRANT {grant['privilege']} ON FUNCTION {signature} TO {role}"+(' WITH GRANT OPTION' if grant['grantable'] else '')+';')
    for table in tables:
        name=qualified(table['name'])
        ddl.append(f'ALTER TABLE {name} '+('ENABLE' if table['rls'] else 'DISABLE')+' ROW LEVEL SECURITY;')
        if table.get('force_rls'): ddl.append(f'ALTER TABLE {name} FORCE ROW LEVEL SECURITY;')
        ddl.append(f'REVOKE ALL ON TABLE {name} FROM PUBLIC,anon,authenticated,service_role;')
        for grant in table['grants']:
            role='PUBLIC' if grant['role']=='PUBLIC' else ident(grant['role'])
            ddl.append(f"GRANT {grant['privilege']} ON TABLE {name} TO {role}"+(' WITH GRANT OPTION' if grant['grantable'] else '')+';')
    for seq in schema['sequences']:
        ddl.append(f"GRANT ALL ON SEQUENCE {qualified(seq['name'])} TO postgres,anon,authenticated,service_role;")
    for policy in schema['policies']:
        roles=', '.join('PUBLIC' if r.lower()=='public' else ident(r) for r in policy['roles'])
        statement=f"CREATE POLICY {ident(policy['policyname'])} ON {qualified(policy['tablename'])} AS {policy['permissive']} FOR {policy['cmd']} TO {roles}"
        if policy['qual']: statement+=' USING ('+policy['qual']+')'
        if policy['with_check']: statement+=' WITH CHECK ('+policy['with_check']+')'
        ddl.append(statement+';')
    for trigger in schema['triggers']: ddl.append(trigger['definition'].rstrip(';')+';')
    ddl.append('COMMIT;')
    (output/'01-create-business-schema.sql').write_text('\n'.join(ddl)+'\n',encoding='utf-8')
    restore=['-- Data only. Refuses nonempty tables. Never deletes or overwrites records.',
             'BEGIN;', "SET LOCAL TIME ZONE 'UTC';", 'SET LOCAL standard_conforming_strings=on;']
    for table in tables:
        name=qualified(table['name'])
        restore.append(f"DO $guard$ BEGIN IF EXISTS(SELECT 1 FROM {name}) THEN RAISE EXCEPTION 'Nonempty target: {table['name']}; restore stopped'; END IF; END; $guard$;")
    for table in tables:
        name=qualified(table['name']);columns=','.join(ident(c['name']) for c in table['columns'])
        rows=json.dumps(snapshot['data'][table['name']],ensure_ascii=False,separators=(',',':'))
        restore.append(f'INSERT INTO {name} ({columns}) SELECT {columns} FROM jsonb_populate_recordset(NULL::{name},{literal(rows)}::jsonb);')
        restore.append(f"DO $verify$ BEGIN IF (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]'::jsonb) FROM {name} t) IS DISTINCT FROM {literal(rows)}::jsonb THEN RAISE EXCEPTION 'Restore verification failed: {table['name']}'; END IF; END; $verify$;")
    for seq in schema['sequences']:
        if seq['last_value'] is not None: restore.append(f"SELECT pg_catalog.setval({literal('public.'+seq['name'])},{seq['last_value']},true);")
    restore.append('COMMIT;')
    (output/'02-restore-business-data.sql').write_text('\n'.join(restore)+'\n',encoding='utf-8')
    manifest={'format':snapshot['format'],'project_ref':snapshot['project_ref'],'snapshot_at':snapshot['snapshot_at'],
              'row_counts':{name:len(rows) for name,rows in snapshot['data'].items()},
              'sha256':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in output.iterdir() if p.is_file() and p.name not in {'manifest.json'}}}
    (output/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    return manifest

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('backup',type=pathlib.Path)
    parser.add_argument('output',type=pathlib.Path)
    args=parser.parse_args()
    manifest=prepare(json.loads(args.backup.read_text(encoding='utf-8')),args.output)
    print(json.dumps({'snapshot_at':manifest['snapshot_at'],'row_counts':manifest['row_counts']}))
