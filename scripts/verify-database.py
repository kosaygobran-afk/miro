"""Run migrations and access-control tests in disposable local PostgreSQL.

Requires PostgreSQL server binaries on PATH or Homebrew PostgreSQL 17.
Never connects to the linked Supabase project.
"""

import os
import pathlib
import runpy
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
initdb = str(bin_dir / "initdb")


def run(args, *, server_log=None, **kwargs):
    result = subprocess.run(args, capture_output=True, text=True, **kwargs)
    if result.returncode:
        message = result.stderr or result.stdout
        if server_log and server_log.is_file():
            message += "\n" + server_log.read_text(errors="replace")
        raise RuntimeError(message)
    return result.stdout


with tempfile.TemporaryDirectory(prefix="miro-db-tests-") as directory:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    data = str(pathlib.Path(directory) / "data")
    server_log = pathlib.Path(directory) / "postgres.log"
    run([initdb, "-D", data, "-A", "trust", "--no-locale"])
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
    try:
        run(
            sql,
            input="""
          create role anon;
          create role authenticated;
          create role service_role bypassrls;
          create schema auth;
          create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}'::jsonb);
          create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
          create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role',true),''), nullif(current_setting('role',true),'none')) $$;
          grant usage on schema auth, public to anon, authenticated, service_role;
          grant execute on function auth.uid() to anon, authenticated, service_role;
          grant execute on function auth.role() to anon, authenticated, service_role;
        """,
        )
        for migration in sorted((root / "supabase/migrations").glob("*.sql")):
            upgrade_fixture = (
                root
                / "supabase/tests/upgrades"
                / f"{migration.name.split('_', 1)[0]}.sql"
            )
            if upgrade_fixture.is_file():
                run(sql + ["-v", "verify_upgrade=false", "-f", str(upgrade_fixture)])
            run(sql + ["-f", str(migration)])
            print("PASS migration", migration.name)
            if upgrade_fixture.is_file():
                run(sql + ["-v", "verify_upgrade=true", "-f", str(upgrade_fixture)])
                print("PASS upgrade", upgrade_fixture.name)
        runpy.run_path(str(root / "supabase/tests/pos_concurrency.py"))[
            "verify_pos_concurrency"
        ](sql, run)
        runpy.run_path(str(root / "supabase/tests/optional_offers_concurrency.py"))[
            "verify_optional_offers_concurrency"
        ](sql, run)
        for test in sorted((root / "supabase/tests").glob("*.sql")):
            run(sql + ["-f", str(test)])
            print("PASS test", test.name)
    finally:
        run([str(bin_dir / "pg_ctl"), "-D", data, "-m", "fast", "stop"])
