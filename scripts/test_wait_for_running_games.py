import os
import subprocess
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

SCRIPT_PATH = Path(__file__).resolve().parent / "wait-for-running-games.sh"
READINESS_PATH = "/api/deployments/readiness"
RUNNING = (200, '{"gamesRunning":true}')
IDLE = (200, '{"gamesRunning":false}')
UNKNOWN_ROUTE = (401, "")
BROKEN = (503, "")
RATE_LIMITED = (429, "")
FAILED_CHECKS_BEFORE_DEPLOY = 5


class WaitForRunningGamesTest(unittest.TestCase):

    def run_script(self, answers: list[tuple[int, str]], maximum_wait_seconds: int = 30) -> tuple[int, str, int]:
        requests: list[str] = []

        class ReadinessHandler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                status_code, body = answers[min(len(requests), len(answers) - 1)]
                requests.append(self.path)
                self.send_response(status_code)
                self.end_headers()
                self.wfile.write(body.encode())

            def log_message(self, *arguments: object) -> None:
                return

        server = HTTPServer(("127.0.0.1", 0), ReadinessHandler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            completed = subprocess.run(
                ["bash", str(SCRIPT_PATH)],
                env={
                    **os.environ,
                    "CORE_API_URL": f"http://127.0.0.1:{server.server_port}/",
                    "POLL_SECONDS": "0.05",
                    "MAXIMUM_WAIT_SECONDS": str(maximum_wait_seconds),
                },
                capture_output=True,
                text=True,
                timeout=60,
                check=False,
            )
        finally:
            server.shutdown()
            server.server_close()
        self.assertEqual(set(requests), {READINESS_PATH})
        return completed.returncode, completed.stdout, len(requests)

    def test_waits_for_the_running_game_to_end(self) -> None:
        exit_code, output, request_count = self.run_script([RUNNING, RUNNING, RATE_LIMITED, IDLE])
        self.assertEqual((exit_code, request_count), (0, 4))
        self.assertIn("No game is running", output)

    def test_deploys_nothing_when_games_never_stop(self) -> None:
        exit_code, output, _ = self.run_script([RUNNING], maximum_wait_seconds=0)
        self.assertEqual(exit_code, 1)
        self.assertIn("Nothing was deployed", output)

    def test_goes_on_when_the_running_release_has_no_check(self) -> None:
        exit_code, output, request_count = self.run_script([UNKNOWN_ROUTE])
        self.assertEqual((exit_code, request_count), (0, 1))
        self.assertIn("::warning::", output)

    def test_goes_on_when_the_server_stays_down(self) -> None:
        exit_code, _, request_count = self.run_script([BROKEN])
        self.assertEqual((exit_code, request_count), (0, FAILED_CHECKS_BEFORE_DEPLOY))

    def test_one_failed_check_does_not_interrupt_a_game(self) -> None:
        exit_code, _, request_count = self.run_script([RUNNING, BROKEN, RUNNING, IDLE])
        self.assertEqual((exit_code, request_count), (0, 4))


if __name__ == "__main__":
    unittest.main()
