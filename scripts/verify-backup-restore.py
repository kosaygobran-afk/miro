"""Rehearse a logical backup and restore in disposable PostgreSQL clusters.

It applies every repository migration to a source cluster, writes synthetic
marker rows, dumps with pg_dump, restores into a second empty cluster and
checks that schema, data and security-definer functions survive. It never
connects to the linked Supabase project.
"""

import os
import pathlib
import shutil
import socket
import subprocess
import tempfile

root = pathlib.Path(__file__).resolve().parents[1]


def discover_bin_dir():
    configured = os.environ.get("MIRO_POSTGRES_BIN")
    if configured:
        return pathlib.Path(configured)
    initdb = shutil.which("initdb")
    if initdb:
        return pathlib.Path(initdb).parent
    pg_config = shutil.which("pg_config")
    if pg_config:
        bindir = subprocess.run(
            [pg_config, "--bindir"], capture_output=True, text=True, check=True
        ).stdout.strip()
        if bindir:
            return pathlib.Path(bindir)
    for candidate in (
        "/opt/homebrew/opt/postgresql@17/bin",
        "/usr/lib/postgresql/17/bin",
        "/usr/lib/postgresql/16/bin",
    ):
        if pathlib.Path(candidate, "initdb").exists():
            return pathlib.Path(candidate)
    return None


bin_dir = discover_bin_dir()
if bin_dir is None or not pathlib.Path(bin_dir, "initdb").exists():
    raise SystemExit(
        "Install PostgreSQL and put initdb/pg_ctl/psql on PATH, "
        "or set MIRO_POSTGRES_BIN."
    )

ROLES = """
create role anon;
create role authenticated;
create role service_role bypassrls;
"""

BOOTSTRAP = """
create schema auth;
create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role',true),''), nullif(current_setting('role',true),'none')) $$;
create publication supabase_realtime;
grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant execute on function auth.role() to anon, authenticated, service_role;
"""

MARKERS = """
insert into public.categories(id, slug, name_he, name_en)
values ('bb820000-0000-4000-8000-000000000001', 'restore-root', 'שחזור', 'Restore');
insert into public.products
  (id, category_id, slug, name_he, name_en, status, price)
values ('bb830000-0000-4000-8000-000000000001',
  'bb820000-0000-4000-8000-000000000001',
  'restore-product', 'מוצר שחזור', 'Restore product', 'draft', 19.90);
insert into public.product_variants
  (id, product_id, sku, is_default, is_active, stock_qty)
values ('bb840000-0000-4000-8000-000000000001',
  'bb830000-0000-4000-8000-000000000001', 'RESTORE-SKU', true, true, 7);
insert into public.commerce_outbox
  (id, effect_type, aggregate_type, aggregate_id, effect_key, state)
values ('bb850000-0000-4000-8000-000000000001', 'payment.query',
  'payment_attempt', 'bb860000-0000-4000-8000-000000000001',
  'restore-effect', 'pending');
"""


def run(args, *, server_log=None, **kwargs):
    env = {key: value for key, value in os.environ.items() if not key.startswith("PG")}
    result = subprocess.run(args, capture_output=True, text=True, env=env, **kwargs)
    if result.returncode:
        message = result.stderr or result.stdout
        if server_log and server_log.is_file():
            message += "\n" + server_log.read_text(errors="replace")
        raise RuntimeError(message)
    return result.stdout


def start_cluster(directory, label):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    data = str(pathlib.Path(directory) / f"{label}-data")
    server_log = pathlib.Path(directory) / f"{label}.log"
    run([str(bin_dir / "initdb"), "-D", data, "-A", "trust", "--no-locale"])
    run(
        [
            str(bin_dir / "pg_ctl"),
            "-D",
            data,
            "-l",
            str(server_log),
            "-o",
            f"-p {port} -h 127.0.0.1 -c unix_socket_directories=",
            "start",
        ],
        server_log=server_log,
    )
    sql = [
        str(bin_dir / "psql"),
        "-h",
        "127.0.0.1",
        "-p",
        str(port),
        "-d",
        "postgres",
        "-v",
        "ON_ERROR_STOP=1",
    ]
    return data, sql, port


def stop_cluster(data):
    run([str(bin_dir / "pg_ctl"), "-D", data, "-m", "fast", "stop"])


with tempfile.TemporaryDirectory(prefix="miro-restore-") as directory:
    source_data = target_data = None
    try:
        source_data, source_sql, source_port = start_cluster(directory, "source")
        run(source_sql, input=ROLES + BOOTSTRAP)
        for migration in sorted((root / "supabase/migrations").glob("*.sql")):
            upgrade_fixture = (
                root
                / "supabase/tests/upgrades"
                / f"{migration.name.split('_', 1)[0]}.sql"
            )
            if upgrade_fixture.is_file():
                run(
                    source_sql
                    + ["-v", "verify_upgrade=false", "-f", str(upgrade_fixture)]
                )
            run(source_sql + ["-f", str(migration)])
            if upgrade_fixture.is_file():
                run(
                    source_sql
                    + ["-v", "verify_upgrade=true", "-f", str(upgrade_fixture)]
                )
        run(source_sql, input=MARKERS)
        dump = str(pathlib.Path(directory) / "miro.dump")
        run(
            [
                str(bin_dir / "pg_dump"),
                "-h",
                "127.0.0.1",
                "-p",
                str(source_port),
                "-d",
                "postgres",
                "-Fc",
                "-f",
                dump,
            ]
        )
        print(
            "PASS source migration and pg_dump",
            pathlib.Path(dump).stat().st_size,
            "bytes",
        )
        stop_cluster(source_data)
        source_data = None

        target_data, target_sql, target_port = start_cluster(directory, "target")
        run(target_sql, input=ROLES)
        run(
            [
                str(bin_dir / "pg_restore"),
                "-h",
                "127.0.0.1",
                "-p",
                str(target_port),
                "-d",
                "postgres",
                "--no-owner",
                "--exit-on-error",
                dump,
            ]
        )
        print("PASS pg_restore into an empty cluster")
        run(
            target_sql,
            input="""
          do $$
          begin
            if (select count(*) from public.products where slug = 'restore-product') <> 1
              or (select count(*) from public.product_variants where sku = 'RESTORE-SKU') <> 1
              or (select count(*) from public.commerce_outbox where effect_key = 'restore-effect') <> 1
              or (select stock_qty from public.product_variants where sku = 'RESTORE-SKU') <> 7 then
              raise exception 'Restored marker rows do not match the source';
            end if;
            if has_function_privilege('anon', 'public.commerce_outbox_status()', 'EXECUTE')
              or has_function_privilege('anon', 'public.management_user_directory(text,text,text,integer,integer)', 'EXECUTE')
              or not has_function_privilege('authenticated', 'public.management_user_directory(text,text,text,integer,integer)', 'EXECUTE')
              or has_function_privilege('anon', 'public.catalog_quality_report()', 'EXECUTE')
              or not has_function_privilege('service_role', 'public.catalog_quality_report()', 'EXECUTE') then
              raise exception 'Restored function grants do not match the source';
            end if;
          end $$;
          set role service_role;
          select public.catalog_quality_report();
          reset role;
          set role authenticated;
          do $$
          begin
            begin
              perform public.commerce_outbox_status();
              raise exception 'Restored outbox allowed a session without an active role';
            exception when insufficient_privilege then null;
            end;
          end $$;
        """,
        )
        print("PASS restored data and security-definer functions")
        stop_cluster(target_data)
        target_data = None
    finally:
        for data in (source_data, target_data):
            if data:
                try:
                    stop_cluster(data)
                except Exception:
                    pass
