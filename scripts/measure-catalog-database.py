"""Measure actual store catalog reads on the verifier's disposable database."""

import contextlib
import os
import pathlib
import secrets
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request


def free_port():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


@contextlib.contextmanager
def serve_postgrest(executable, pg_port, max_rows, secret, environment, log_path):
    port = free_port()
    origin = f"http://127.0.0.1:{port}"
    settings = environment | {
        "PGRST_DB_URI": f"postgresql://catalog_benchmark@127.0.0.1:{pg_port}/postgres",
        "PGRST_DB_SCHEMAS": "public",
        "PGRST_DB_ANON_ROLE": "anon",
        "PGRST_DB_PLAN_ENABLED": "true",
        "PGRST_JWT_SECRET": secret,
        "PGRST_SERVER_HOST": "127.0.0.1",
        "PGRST_SERVER_PORT": str(port),
    }
    if max_rows is not None:
        settings["PGRST_DB_MAX_ROWS"] = str(max_rows)
    with log_path.open("w") as log:
        server = subprocess.Popen([executable], stdout=log, stderr=subprocess.STDOUT, env=settings)
        try:
            deadline = time.monotonic() + 30
            while server.poll() is None and time.monotonic() < deadline:
                try:
                    with urllib.request.urlopen(origin + "/", timeout=1) as response:
                        if response.status == 200:
                            break
                except OSError:
                    time.sleep(0.1)
            else:
                raise RuntimeError(log_path.read_text(errors="replace"))
            yield origin
        finally:
            if server.poll() is None:
                server.terminate()
                try:
                    server.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    server.kill()
                    server.wait()


def measure_catalog_database(root, sql, port, run):
    executable = os.environ.get("MIRO_POSTGREST_BIN") or shutil.which("postgrest")
    if not executable:
        raise SystemExit("Set MIRO_POSTGREST_BIN to a local PostgREST executable.")
    if not pathlib.Path(executable).is_file():
        raise SystemExit("MIRO_POSTGREST_BIN does not point to an executable file.")

    evidence = root / "test-results" / "catalog-database-benchmark"
    evidence.mkdir(parents=True, exist_ok=True)
    environment = {key: os.environ[key] for key in ("PATH", "TMPDIR", "LANG", "LC_ALL") if key in os.environ}
    secret = secrets.token_urlsafe(48)
    run(sql, input="""
      create role catalog_benchmark login noinherit;
      grant anon, authenticated to catalog_benchmark;
      create or replace function auth.uid() returns uuid language sql stable as $$
        select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
          nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
      $$;
      insert into auth.users(id, email, email_confirmed_at)
        values ('00000000-0000-4000-8000-000000009121', 'catalog-benchmark@local.test', now());
      update public.user_roles set role='worker' where user_id='00000000-0000-4000-8000-000000009121';
      insert into public.categories(id, slug, name_he, name_en, sort_order)
        select md5('perf-root-' || n)::uuid, 'perf-root-' || n,
          'קטגוריית בדיקה ' || n, 'Benchmark category ' || n, n
        from generate_series(1, 12) n;
      insert into public.categories(id, parent_id, slug, name_he, name_en, sort_order)
        select md5('perf-child-' || r || '-' || c)::uuid, md5('perf-root-' || r)::uuid,
          'perf-child-' || r || '-' || c, 'תת קטגוריה ' || c, 'Benchmark child ' || c, c
        from generate_series(1, 12) r cross join generate_series(1, 4) c;
    """)
    with tempfile.TemporaryDirectory(prefix="miro-catalog-data-api-") as directory:
        logs = pathlib.Path(directory)
        with contextlib.ExitStack() as running:
            origins = {
                name: running.enter_context(
                    serve_postgrest(executable, port, row_limit, secret, environment, logs / f"{name}.log")
                )
                for name, row_limit in (("uncapped", None), ("capped", 1000))
            }
            previous = 0
            for size in (100, 1000, 10000):
                run(sql + ["-v", f"first={previous + 1}", "-v", f"last={size}", "-f", str(root / "scripts/catalog-performance-fixtures.sql")])
                subprocess.run(
                    ["node", str(root / "scripts/measure-catalog-database.mjs")],
                    cwd=root,
                    env=environment | {
                        "MIRO_BENCHMARK_CATALOG_SIZE": str(size),
                        "MIRO_BENCHMARK_CAPPED_ORIGIN": origins["capped"],
                        "MIRO_BENCHMARK_UNCAPPED_ORIGIN": origins["uncapped"],
                        "MIRO_BENCHMARK_JWT_SECRET": secret,
                        "MIRO_BENCHMARK_OUTPUT_DIR": str(evidence),
                    },
                    timeout=240,
                    check=True,
                )
                previous = size
