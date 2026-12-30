import os
import subprocess
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

SCRIPT_PATH = Path(__file__).resolve().parent / "publish-website.sh"
HOOK_PATH = "/hook-secret"
MAXIMUM_ATTEMPTS = 3
CREATED = 201
BROKEN = 503


class PublishWebsiteTest(unittest.TestCase):

    def run_script(self, answers: list[int]) -> tuple[int, str, list[tuple[str, str]]]:
        requests: list[tuple[str, str]] = []

        class HookHandler(BaseHTTPRequestHandler):
            def do_POST(self) -> None:
                status_code = answers[min(len(requests), len(answers) - 1)]
                requests.append((self.command, self.path))
                self.send_response(status_code)
                self.end_headers()

            def log_message(self, *arguments: object) -> None:
                return

        server = HTTPServer(("127.0.0.1", 0), HookHandler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            exit_code, output = self.run_with(f"http://127.0.0.1:{server.server_port}{HOOK_PATH}")
        finally:
            server.shutdown()
            server.server_close()
        return exit_code, output, requests

    def run_with(self, hook_url: str) -> tuple[int, str]:
        completed = subprocess.run(
            ["bash", str(SCRIPT_PATH)],
            env={**os.environ, "VERCEL_DEPLOY_HOOK_URL": hook_url, "RETRY_SECONDS": "0"},
            capture_output=True, text=True, timeout=60, check=False,
        )
        return completed.returncode, completed.stdout + completed.stderr

    def test_one_accepted_request_is_enough(self) -> None:
        exit_code, output, requests = self.run_script([CREATED])

        self.assertEqual(exit_code, 0)
        self.assertEqual(requests, [("POST", HOOK_PATH)])
        self.assertNotIn(HOOK_PATH, output)

    def test_a_refused_request_is_sent_again(self) -> None:
        exit_code, _, requests = self.run_script([BROKEN, CREATED])

        self.assertEqual(exit_code, 0)
        self.assertEqual(len(requests), 2)

    def test_the_run_fails_when_vercel_keeps_refusing(self) -> None:
        exit_code, output, requests = self.run_script([BROKEN])

        self.assertEqual(exit_code, 1)
        self.assertEqual(len(requests), MAXIMUM_ATTEMPTS)
        self.assertNotIn(HOOK_PATH, output)

    def test_a_missing_secret_fails_loudly(self) -> None:
        exit_code, output = self.run_with("")

        self.assertEqual(exit_code, 1)
        self.assertIn("VERCEL_DEPLOY_HOOK_URL is missing", output)


if __name__ == "__main__":
    unittest.main()
