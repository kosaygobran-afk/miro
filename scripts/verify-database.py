"""Run migrations and access-control tests in disposable local PostgreSQL.

Requires PostgreSQL server binaries on PATH or Homebrew PostgreSQL 17.
Never connects to the linked Supabase project.
"""

import argparse
import os
import pathlib
import runpy
import shutil
import socket
import subprocess
import tempfile

root = pathlib.Path(__file__).resolve().parents[1]


# Read-only linked history captured on 2026-12-05. Reconstruct its migration
# shape in disposable PostgreSQL, then replay the security pair first.
RELEASE_018_LAST_MIGRATION = "20261205010000"
SERVICE_ONLY_LIMITER_MIGRATION = "20261205020000"
RELEASE_018_PENDING = (
    "20261125100000",  # Worker request isolation must precede account privacy.
    "20261204010000",
    "20261125050000",
    "20261125060000",
    "20261125070000",
    "20261125080000",
    "20261127010000",
    "20261201010000",
    "20261201020000",
    "20261204020000",
    "20261204030000",
    "20261204040000",
    "20261205010000",
)

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument(
    "--rehearse-018-rollout",
    action="store_true",
    help="Reconstruct the 0.1.8 linked migration ledger before replaying pending migrations.",
)
parser.add_argument(
    "--catalog-performance",
    action="store_true",
    help="Measure synthetic catalog queries and plans through local PostgREST.",
)
args = parser.parse_args()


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
    env = {key: value for key, value in os.environ.items() if not key.startswith("PG")}
    result = subprocess.run(args, capture_output=True, text=True, env=env, **kwargs)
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
        migrations = {
            path.name.split("_", 1)[0]: path
            for path in sorted((root / "supabase/migrations").glob("*.sql"))
        }

        def apply_migration(version):
            migration = migrations[version]
            upgrade_fixture = root / "supabase/tests/upgrades" / f"{version}.sql"
            if upgrade_fixture.is_file():
                run(sql + ["-v", "verify_upgrade=false", "-f", str(upgrade_fixture)])
            run(sql + ["-f", str(migration)])
            print("PASS migration", migration.name)
            if upgrade_fixture.is_file():
                run(sql + ["-v", "verify_upgrade=true", "-f", str(upgrade_fixture)])
                print("PASS upgrade", upgrade_fixture.name)

        if args.rehearse_018_rollout:
            installed = [
                version
                for version in migrations
                if version <= RELEASE_018_LAST_MIGRATION
                and version not in RELEASE_018_PENDING
            ]
            if len(installed) != 71:
                raise RuntimeError("The 0.1.8 rehearsal baseline must contain 71 migrations")
            for version in installed:
                apply_migration(version)
            print("PASS reproduced 71-version linked migration ledger")
            for version in RELEASE_018_PENDING:
                apply_migration(version)
            for version in migrations:
                if (
                    version > RELEASE_018_LAST_MIGRATION
                    and version != SERVICE_ONLY_LIMITER_MIGRATION
                ):
                    apply_migration(version)
            # The serving app must use its private limiter before this step.
            apply_migration(SERVICE_ONLY_LIMITER_MIGRATION)
        else:
            for version in migrations:
                apply_migration(version)
        if args.catalog_performance:
            runpy.run_path(str(root / "scripts/measure-catalog-database.py"))[
                "measure_catalog_database"
            ](root, sql, port, run)
        else:
            runpy.run_path(str(root / "supabase/tests/commerce_outbox_concurrency.py"))[
                "verify_outbox_concurrency"
            ](sql, run)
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
