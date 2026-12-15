"""Unit tests for the hittiguess load test runner and local seeder."""

import asyncio
from email.message import Message
import io
import json
from pathlib import Path
import sys
import unittest
import urllib.request
import urllib.response

LOADTEST_DIR = Path(__file__).resolve().parent
if str(LOADTEST_DIR) not in sys.path:
    sys.path.insert(0, str(LOADTEST_DIR))

import run_loadtest  # noqa: E402
import seed_local_data  # noqa: E402

SAMPLE_PROMETHEUS_TEXT = """
# HELP process_cpu_usage The recent cpu usage for the Java Virtual Machine process
# TYPE process_cpu_usage gauge
process_cpu_usage 0.425
system_cpu_usage 0.5125
jvm_memory_used_bytes{area="heap",id="G1 Eden Space"} 104857600
jvm_memory_used_bytes{area="heap",id="G1 Old Gen"} 52428800
jvm_memory_used_bytes{area="nonheap",id="Metaspace"} 62914560
jvm_memory_max_bytes{area="heap",id="G1 Eden Space"} -1
jvm_memory_max_bytes{area="heap",id="G1 Old Gen"} 1610612736
jvm_threads_live_threads 47.0
hikaricp_connections_active{pool="HikariPool-1"} 3.0
hikaricp_connections_pending{pool="HikariPool-1"} 0.0
""".strip()


class InMemoryHttpHandler(urllib.request.HTTPHandler):
    """Test transport handler that exercises CookieJar and CSRF header extraction without sockets."""

    handler_order = 100

    def __init__(self) -> None:
        super().__init__()
        self.recorded_requests = []

    def http_open(self, request: urllib.request.Request) -> urllib.response.addinfourl:
        self.recorded_requests.append(
            {
                "method": request.get_method(),
                "url": request.full_url,
                "xsrf": request.get_header("X-xsrf-token"),
                "forwarded": request.get_header("X-forwarded-for"),
                "cookie": request.get_header("Cookie"),
            }
        )
        response_headers = Message()
        if request.full_url.endswith("/auth/login"):
            response_headers["Set-Cookie"] = "access_token=jwt-secret-value; Path=/; HttpOnly"
            response_headers["Content-Type"] = "application/json"
            body = b'{"id": 42, "username": "p1"}'
            status_code = 200
        elif request.full_url.endswith("/api/groups/active"):
            response_headers["Set-Cookie"] = "XSRF-TOKEN=csrf-token-value; Path=/"
            body = b""
            status_code = 204
        else:
            response_headers["Content-Type"] = "application/json"
            body = b'{"id": 99}'
            status_code = 200

        response = urllib.response.addinfourl(io.BytesIO(body), response_headers, request.full_url, code=status_code)
        response.msg = "OK"
        return response


class TestPrometheusParsing(unittest.TestCase):
    def test_parses_cpu_heap_nonheap_threads_and_hikari(self) -> None:
        parsed = run_loadtest.parse_prometheus_metrics(SAMPLE_PROMETHEUS_TEXT)
        self.assertEqual(parsed["process_cpu_percent"], 42.5)
        self.assertEqual(parsed["system_cpu_percent"], 51.25)
        self.assertEqual(parsed["heap_used_mib"], 150.0)
        self.assertEqual(parsed["heap_max_mib"], 1536.0)
        self.assertEqual(parsed["nonheap_used_mib"], 60.0)
        self.assertEqual(parsed["live_threads"], 47)
        self.assertEqual(parsed["hikari_active"], 3)
        self.assertEqual(parsed["hikari_pending"], 0)


class TestStompParsing(unittest.TestCase):
    def test_parses_heartbeats_and_concatenated_frames(self) -> None:
        stream_buffer = (
            "\n\n"
            "CONNECTED\nversion:1.2\nheart-beat:10000,10000\n\n\x00"
            "\n"
            'MESSAGE\ndestination:/topic/sessions/5/round\n\n{"type":"GUESS_LOCKED"}\x00'
            "ERROR\nmessage:Bad frame"
        )
        frames, remainder = run_loadtest.parse_stomp_frames_from_buffer(stream_buffer)
        self.assertEqual(len(frames), 2)
        first_frame, second_frame = frames
        self.assertEqual(first_frame.command, "CONNECTED")
        self.assertEqual(first_frame.headers["version"], "1.2")
        self.assertEqual(second_frame.command, "MESSAGE")
        self.assertEqual(second_frame.headers["destination"], "/topic/sessions/5/round")
        self.assertEqual(json.loads(second_frame.body), {"type": "GUESS_LOCKED"})
        self.assertEqual(remainder, "ERROR\nmessage:Bad frame")


    def test_preserves_out_of_order_round_events(self) -> None:
        async def verify_ordering() -> tuple:
            collector = run_loadtest.MetricsCollector()
            error_signal = asyncio.Event()
            client = run_loadtest.StompWebSocketClient(
                "localhost", 8080, "/ws", False, "tok", "http://localhost:3000", collector
            )
            client.round_event_queue.put_nowait({"payload": {"type": "REVEAL_TRIGGERED"}})
            client.round_event_queue.put_nowait({"payload": {"type": "BETTING_SKIP_VOTED"}})
            skip_event = await run_loadtest.wait_for_session_event(
                client, [], error_signal, {"BETTING_SKIP_VOTED"}
            )
            reveal_event = await run_loadtest.wait_for_session_event(
                client, [], error_signal, {"REVEAL_TRIGGERED"}
            )
            return skip_event["type"], reveal_event["type"]

        skip_type, reveal_type = asyncio.run(verify_ordering())
        self.assertEqual(skip_type, "BETTING_SKIP_VOTED")
        self.assertEqual(reveal_type, "REVEAL_TRIGGERED")


class TestBetAssignments(unittest.TestCase):
    def test_assigns_distinct_gaps_and_skips_overflow_bettors(self) -> None:
        session_snapshot = {
            "currentRound": {
                "activePlayerId": 10,
                "djPlayerId": 11,
            },
            "players": [
                {"id": 10, "status": "ACTIVE", "tokenCount": 2, "timeline": [{"year": 1990}]},
                {"id": 11, "status": "ACTIVE", "tokenCount": 2, "timeline": [{"year": 1985}]},
                {"id": 12, "status": "ACTIVE", "tokenCount": 2, "timeline": [{"year": 2001}]},
                {"id": 13, "status": "ACTIVE", "tokenCount": 1, "timeline": [{"year": 2010}]},
                {"id": 14, "status": "ACTIVE", "tokenCount": 0, "timeline": [{"year": 2015}]},
            ],
        }
        bet_assignments, skip_player_ids = run_loadtest.compute_bet_assignments(
            session_snapshot, placed_position=0
        )
        self.assertEqual(bet_assignments, [(12, 1)])
        self.assertEqual(skip_player_ids, [13])


class TestPercentileAndHttpClient(unittest.TestCase):
    def test_percentile_math(self) -> None:
        values = [10.0, 20.0, 30.0, 40.0, 50.0]
        self.assertEqual(run_loadtest.calculate_percentile(values, 50.0), 30.0)
        self.assertAlmostEqual(run_loadtest.calculate_percentile(values, 95.0), 48.0)

    def test_http_client_stores_cookies_and_sends_csrf_on_mutations(self) -> None:
        client = run_loadtest.PlayerHttpClient(forwarded_for_ip="198.18.0.1")
        transport = InMemoryHttpHandler()
        client.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(client.cookie_jar),
            transport,
        )

        login_status, login_body = client.request(
            "POST",
            "http://loadtest.local/auth/login",
            {"email": "p1@hittiguess.local", "password": "pw"},
        )
        self.assertEqual(login_status, 200)
        self.assertEqual(login_body["id"], 42)
        self.assertEqual(client.get_cookie_value("access_token"), "jwt-secret-value")

        csrf_status, unused_csrf_body = client.request("GET", "http://loadtest.local/api/groups/active")
        self.assertEqual(csrf_status, 204)
        self.assertEqual(client.get_cookie_value("XSRF-TOKEN"), "csrf-token-value")

        group_status, group_body = client.request(
            "POST",
            "http://loadtest.local/api/groups",
            {"replaceCurrentGroup": True},
        )
        self.assertEqual(group_status, 200)
        self.assertEqual(group_body["id"], 99)

        login_req, get_req, post_req = transport.recorded_requests
        self.assertIsNone(login_req["xsrf"])
        self.assertIsNone(get_req["xsrf"])
        self.assertEqual(post_req["xsrf"], "csrf-token-value")
        self.assertEqual(post_req["forwarded"], "198.18.0.1")
        self.assertIn("access_token=jwt-secret-value", post_req["cookie"])
        self.assertIn("XSRF-TOKEN=csrf-token-value", post_req["cookie"])

    def test_failed_actions_report_errors(self) -> None:
        async def record_failure() -> run_loadtest.MetricsCollector:
            collector = run_loadtest.MetricsCollector()
            await collector.record_action("auth_login", 0.05, False, "HTTP 401")
            return collector

        collector = asyncio.run(record_failure())
        self.assertEqual(collector.total_actions_failed, 1)
        self.assertEqual(collector.error_messages, ["auth_login: HTTP 401"])

    def test_wait_for_session_event_raises_on_error_before_reading_buffer(self) -> None:
        async def run_wait() -> dict[str, object]:
            collector = run_loadtest.MetricsCollector()
            client = run_loadtest.StompWebSocketClient(
                "localhost", 8080, "/ws", False, "tok", "http://localhost:3000", collector
            )
            client.error_messages.append("Action rejected")
            client.buffered_round_events.append({"type": "BETTING"})
            error_signal = asyncio.Event()
            error_signal.set()
            player = run_loadtest.PlayerSession(
                player_index=0,
                global_index=0,
                username="p1",
                email="p1@hittiguess.local",
                password="pw",
                http_client=run_loadtest.PlayerHttpClient("198.18.0.1"),
                stomp_client=client,
            )
            return await run_loadtest.wait_for_session_event(
                client,
                [player],
                error_signal,
                {"BETTING"},
                timeout_seconds=0.1,
            )

        with self.assertRaises(RuntimeError):
            asyncio.run(run_wait())


class TestSeedLocalData(unittest.TestCase):
    def test_builds_idempotent_seed_sql_and_parses_playlist_id(self) -> None:
        sql_text = seed_local_data.build_seed_sql(4, 10, seed_local_data.DEFAULT_PASSWORD_HASH)
        self.assertIn("loadtest_player_001@hittiguess.local", sql_text)
        self.assertIn("loadtest_player_004@hittiguess.local", sql_text)
        self.assertIn("LDTST000001", sql_text)
        self.assertIn("LDTST000010", sql_text)
        self.assertIn("ON CONFLICT (email) DO UPDATE", sql_text)
        self.assertEqual(seed_local_data.parse_playlist_id("BEGIN\n17\nCOMMIT\n"), 17)


if __name__ == "__main__":
    unittest.main()
