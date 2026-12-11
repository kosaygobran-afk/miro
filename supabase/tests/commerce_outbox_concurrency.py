"""Exercise competing outbox claims in the verifier's disposable PostgreSQL."""

import json
import os
import selectors
import subprocess


def verify_outbox_concurrency(sql, run):
    first_id = "ee750000-0000-4000-8000-000000000001"
    second_id = "ee750000-0000-4000-8000-000000000002"
    session_sql = sql + ["-X", "-qAt"]
    service_transaction = """
      begin;
      set local statement_timeout = '5s';
      set local role service_role;
      set local request.jwt.claim.role = 'service_role';
    """

    def service(statement):
        return run(session_sql, input=f"{service_transaction}\n{statement}\ncommit;")

    def claim(worker):
        return f"select row_to_json(job) from public.commerce_claim_outbox('{worker}', 1, 120) job;"

    def reject_finish(job_id, token):
        service(f"""
          do $$ begin
            perform public.commerce_finish_outbox('{job_id}', '{token}', true);
            raise exception 'An obsolete outbox lease was accepted';
          exception when sqlstate 'PT409' then null;
          end $$;
        """)

    held = None
    try:
        run(sql, input=f"""
          insert into public.commerce_outbox
            (id, effect_type, aggregate_type, aggregate_id, effect_key, available_at)
          values
            ('{first_id}', 'payment.query', 'payment_attempt', '{first_id}',
             'outbox-concurrent-first', now() - interval '2 days'),
            ('{second_id}', 'payment.query', 'payment_attempt', '{second_id}',
             'outbox-concurrent-second', now() - interval '1 day');
        """)

        held = subprocess.Popen(
            session_sql,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            env={key: value for key, value in os.environ.items() if not key.startswith("PG")},
        )
        held.stdin.write(f"{service_transaction}\n{claim('worker-holding-claim')}\n")
        held.stdin.flush()
        with selectors.DefaultSelector() as ready:
            ready.register(held.stdout, selectors.EVENT_READ)
            if not ready.select(timeout=10):
                raise RuntimeError("The first worker did not acknowledge its claim")
            first = json.loads(held.stdout.readline())
        assert first["id"] == first_id and first["attempts"] == 1, first

        # The first session still holds its transaction and row lock. Without
        # SKIP LOCKED, the competing claim times out instead of leasing row two.
        second = json.loads(service(claim("worker-competing-for-claim")))
        assert second["id"] == second_id and second["attempts"] == 1, second
        assert second["lease_token"] != first["lease_token"]
        _, error = held.communicate("commit;\n", timeout=10)
        if held.returncode:
            raise RuntimeError(error)
        assert not service(claim("worker-checking-duplicate-delivery")).strip()
        print("PASS outbox concurrent workers claim distinct locked rows without duplicate delivery")

        run(sql, input=f"""
          update public.commerce_outbox set leased_until = now() - interval '1 second'
          where id = '{first_id}';
        """)
        reject_finish(first_id, first["lease_token"])
        recovered = json.loads(service(claim("worker-recovering-expired-lease")))
        assert recovered["id"] == first_id and recovered["attempts"] == 2, recovered
        assert recovered["lease_token"] != first["lease_token"]
        reject_finish(first_id, first["lease_token"])
        finished = json.loads(service(f"""
          select public.commerce_finish_outbox(
            '{first_id}', '{recovered['lease_token']}', true);
        """))
        assert finished == {"id": first_id, "state": "done"}, finished
        reject_finish(first_id, recovered["lease_token"])
        assert not service(claim("worker-checking-completed-delivery")).strip()
        print("PASS outbox expired lease recovery replaces the token and rejects late or duplicate finishes")
    finally:
        if held is not None and held.poll() is None:
            held.kill()
            held.communicate(timeout=10)
        run(sql, input=f"delete from public.commerce_outbox where id in ('{first_id}', '{second_id}');")
