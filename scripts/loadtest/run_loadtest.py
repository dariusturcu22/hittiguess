#!/usr/bin/env python3
"""Load testing runner for Hittiguess core and AI microservices.

Simulates N concurrent games of 4 to 8 players performing cookie/CSRF login,
group creation and joins, audio capability and audio check, STOMP WebSocket
connections, voice/song signaling, card placements, and betting.
Measures real round-trip latencies and scrapes Prometheus metrics from Actuator.
"""

import argparse
import asyncio
import base64
from dataclasses import dataclass, field
import http.cookiejar
import json
import math
import os
import re
import ssl
import sys
import time
from typing import Any, Dict, List, Optional, Set, Tuple
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_GAMES_COUNT = 5
DEFAULT_PLAYERS_PER_GAME = 4
MINIMUM_PLAYERS_PER_GAME = 4
MAXIMUM_PLAYERS_PER_GAME = 8
DEFAULT_ROUNDS_COUNT = 2
DEFAULT_CORE_URL = "http://localhost:8080"
DEFAULT_MANAGEMENT_URL = "http://localhost:8081"
DEFAULT_AI_URL = "http://localhost:8000"
DEFAULT_FRONTEND_ORIGIN = "http://localhost:3000"
DEFAULT_PASSWORD = "LoadtestPassword123!"
DEFAULT_USER_PREFIX = "loadtest_player_"
DEFAULT_USER_EMAIL_DOMAIN = "hittiguess.local"
DEFAULT_PLAYLIST_NAME = "Loadtest Catalog"
DEFAULT_WIN_CONDITION_CARDS = 5
DEFAULT_HTTP_TIMEOUT_SECONDS = 20.0
DEFAULT_WEBSOCKET_TIMEOUT_SECONDS = 20.0
DEFAULT_EVENT_WAIT_SECONDS = 35.0
DEFAULT_LOGIN_CONCURRENCY = 4
DEFAULT_METRICS_SAMPLE_INTERVAL_SECONDS = 2.0
STOMP_HEARTBEAT_INTERVAL_SECONDS = 8.0
POST_SUBSCRIBE_SETTLE_SECONDS = 1.0
DEFAULT_SIGNAL_TARGET_INDEX = 1

PERCENTILE_FIFTIETH = 50.0
PERCENTILE_NINETY_FIFTH = 95.0
PERCENTILE_NINETY_NINTH = 99.0
PERCENTAGE_MULTIPLIER = 100.0
MEBIBYTE_DIVISOR = 1024.0 * 1024.0
MILLISECOND_MULTIPLIER = 1000.0
SIMULATED_IP_OCTET_SPAN = 250
SIMULATED_IP_PREFIX = "198.18"
SIMULATED_IP_MIN_OCTET = 1
MAX_RECORDED_ERROR_DETAILS = 50
REPORT_SEPARATOR_WIDTH = 88

WEBSOCKET_MASKING_KEY_LENGTH = 4
WEBSOCKET_NONCE_BYTE_LENGTH = 16
WEBSOCKET_SHORT_PAYLOAD_LIMIT = 125
WEBSOCKET_MEDIUM_PAYLOAD_LIMIT = 0xFFFF
WEBSOCKET_MEDIUM_PAYLOAD_MARKER = 126
WEBSOCKET_LARGE_PAYLOAD_MARKER = 127
WEBSOCKET_FIN_BIT = 0x80
WEBSOCKET_OPCODE_MASK = 0x0F
WEBSOCKET_PAYLOAD_LEN_MASK = 0x7F
WEBSOCKET_MASK_BIT = 0x80
WEBSOCKET_OPCODE_CONTINUATION = 0x0
WEBSOCKET_OPCODE_TEXT = 0x1
WEBSOCKET_OPCODE_CLOSE = 0x8
WEBSOCKET_OPCODE_PING = 0x9
WEBSOCKET_OPCODE_PONG = 0xA
WEBSOCKET_FIN_AND_TEXT_OPCODE = WEBSOCKET_FIN_BIT | WEBSOCKET_OPCODE_TEXT
WEBSOCKET_FIN_AND_PONG_OPCODE = WEBSOCKET_FIN_BIT | WEBSOCKET_OPCODE_PONG
WEBSOCKET_HEADER_BYTES_LEN = 2
WEBSOCKET_MEDIUM_LEN_BYTES = 2
WEBSOCKET_LARGE_LEN_BYTES = 8
HTTP_SWITCHING_PROTOCOLS_STATUS = " 101 "
HTTP_PORT_DEFAULT = 80
HTTPS_PORT_DEFAULT = 443

HTTP_OK = 200
HTTP_CREATED = 201
HTTP_NO_CONTENT = 204
HTTP_CONFLICT = 409
HTTP_NOT_FOUND = 404
HTTP_SERVICE_UNAVAILABLE = 503

ACCESS_TOKEN_COOKIE_NAME = "access_token"
CSRF_COOKIE_NAME = "XSRF-TOKEN"
CSRF_HEADER_NAME = "X-XSRF-TOKEN"
FORWARDED_FOR_HEADER = "X-Forwarded-For"
MUTATING_HTTP_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})

ACTION_AUTH_LOGIN = "auth_login"
ACTION_CSRF_INIT = "csrf_init"
ACTION_GROUP_CREATE = "group_create"
ACTION_GROUP_SETTINGS = "group_settings"
ACTION_GROUP_JOIN = "group_join"
ACTION_AUDIO_CAPABILITY = "audio_capability"
ACTION_STOMP_CONNECT = "stomp_connect"
ACTION_VOICE_SIGNALING = "voice_signaling"
ACTION_AUDIO_CHECK_START = "audio_check_start"
ACTION_AUDIO_CHECK_STATUS = "audio_check_status"
ACTION_SESSION_START = "session_start"
ACTION_SESSION_QUERY_ACTIVE = "session_query_active"
ACTION_SESSION_LINK_OUT = "session_link_out"
ACTION_SONG_SIGNALING = "song_signaling"
ACTION_CARD_PLACEMENT = "card_placement"
ACTION_BET_PLACEMENT = "bet_placement"
ACTION_BET_SKIP = "bet_skip"
ACTION_SESSION_LEAVE = "session_leave"

STOMP_COMMAND_CONNECTED = "CONNECTED"
STOMP_COMMAND_MESSAGE = "MESSAGE"
STOMP_COMMAND_ERROR = "ERROR"
STOMP_NULL_TERMINATOR = "\x00"
STOMP_FRAME_SEPARATOR = "\n\n"
STOMP_HEADER_DESTINATION = "destination"
STOMP_HEADER_MESSAGE = "message"

SESSION_EVENT_GUESS_LOCKED = "GUESS_LOCKED"
SESSION_EVENT_BETTING_OPENED = "BETTING_OPENED"
SESSION_EVENT_BET_PLACED = "BET_PLACED"
SESSION_EVENT_BETTING_SKIP_VOTED = "BETTING_SKIP_VOTED"
SESSION_EVENT_REVEAL_TRIGGERED = "REVEAL_TRIGGERED"
SESSION_EVENT_ROUND_SCORED = "ROUND_SCORED"
SESSION_EVENT_NEXT_ROUND = "NEXT_ROUND"
SESSION_EVENT_SESSION_ENDED = "SESSION_ENDED"
PREVIEW_PHASE_DRAGGING = "DRAGGING"

PROMETHEUS_METRIC_LINE_PATTERN = re.compile(
    r"^(?P<metric_name>[a-zA-Z_:][a-zA-Z0-9_:]*)"
    r"(?:\{(?P<labels>[^}]*)\})?\s+"
    r"(?P<value>[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?|NaN|[+-]?Inf)$"
)
PROMETHEUS_AREA_LABEL_PATTERN = re.compile(r'area="(?P<area>[^"]+)"')


@dataclass
class StompFrame:
    """Parsed STOMP frame containing command, headers, and payload body."""

    command: str
    headers: Dict[str, str]
    body: str


class PlayerHttpClient:
    """Per-player HTTP client that stores cookies and attaches X-XSRF-TOKEN."""

    def __init__(self, forwarded_for_ip: Optional[str] = None, timeout_seconds: float = DEFAULT_HTTP_TIMEOUT_SECONDS):
        self.cookie_jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cookie_jar))
        self.forwarded_for_ip = forwarded_for_ip
        self.timeout_seconds = timeout_seconds

    def get_cookie_value(self, cookie_name: str) -> Optional[str]:
        """Returns the current value of the named cookie from this player's jar."""
        for cookie in self.cookie_jar:
            if cookie.name == cookie_name and cookie.value:
                return cookie.value
        return None

    def request(
        self,
        method: str,
        url: str,
        payload_dictionary: Optional[Dict[str, Any]] = None,
    ) -> Tuple[int, Any]:
        """Executes an HTTP request using this player's cookie jar and CSRF token."""
        headers: Dict[str, str] = {"Accept": "application/json"}
        if self.forwarded_for_ip:
            headers[FORWARDED_FOR_HEADER] = self.forwarded_for_ip

        if method.upper() in MUTATING_HTTP_METHODS:
            csrf_token = self.get_cookie_value(CSRF_COOKIE_NAME)
            if csrf_token:
                headers[CSRF_HEADER_NAME] = csrf_token

        encoded_data: Optional[bytes] = None
        if payload_dictionary is not None:
            headers["Content-Type"] = "application/json"
            encoded_data = json.dumps(payload_dictionary).encode("utf-8")

        request_object = urllib.request.Request(url, data=encoded_data, headers=headers, method=method)
        try:
            with self.opener.open(request_object, timeout=self.timeout_seconds) as response:
                status_code = response.getcode()
                response_bytes = response.read()
                if not response_bytes:
                    return status_code, {}
                return status_code, json.loads(response_bytes.decode("utf-8"))
        except urllib.error.HTTPError as http_error:
            error_body = http_error.read().decode("utf-8", errors="replace")
            try:
                parsed_body: Any = json.loads(error_body)
            except Exception:
                parsed_body = {"raw": error_body}
            return http_error.code, parsed_body
        except Exception as network_error:
            return 0, {"error": str(network_error)}


@dataclass
class PlayerSession:
    """Identity, HTTP session state, and STOMP client for one simulated player."""

    player_index: int
    global_index: int
    username: str
    email: str
    password: str
    http_client: PlayerHttpClient
    user_id: Optional[int] = None
    access_token: Optional[str] = None
    stomp_client: Optional["StompWebSocketClient"] = None


@dataclass
class MetricsCollector:
    """Thread-safe collector for action counts, latencies, and WebSocket concurrency."""

    latencies_by_action: Dict[str, List[float]] = field(default_factory=dict)
    active_websockets: int = 0
    peak_websockets: int = 0
    total_actions_succeeded: int = 0
    total_actions_failed: int = 0
    admission_limit_rejections: int = 0
    error_messages: List[str] = field(default_factory=list)
    lock: Optional[asyncio.Lock] = None

    def _get_lock(self) -> asyncio.Lock:
        if self.lock is None:
            self.lock = asyncio.Lock()
        return self.lock

    async def record_action(
        self,
        action_name: str,
        duration_seconds: float,
        is_success: bool,
        error_detail: Optional[str] = None,
    ) -> None:
        async with self._get_lock():
            if is_success:
                self.total_actions_succeeded += 1
                self.latencies_by_action.setdefault(action_name, []).append(
                    duration_seconds * MILLISECOND_MULTIPLIER
                )
            else:
                self.total_actions_failed += 1
                if error_detail and len(self.error_messages) < MAX_RECORDED_ERROR_DETAILS:
                    self.error_messages.append(f"{action_name}: {error_detail}")

    async def record_admission_rejection(self) -> None:
        async with self._get_lock():
            self.admission_limit_rejections += 1

    async def increment_websockets(self) -> None:
        async with self._get_lock():
            self.active_websockets += 1
            if self.active_websockets > self.peak_websockets:
                self.peak_websockets = self.active_websockets

    async def decrement_websockets(self) -> None:
        async with self._get_lock():
            if self.active_websockets > 0:
                self.active_websockets -= 1


def parse_stomp_frames_from_buffer(buffer_text: str) -> Tuple[List[StompFrame], str]:
    """Splits complete null-terminated STOMP frames from a text stream buffer."""
    frames: List[StompFrame] = []
    remaining_text = buffer_text
    while STOMP_NULL_TERMINATOR in remaining_text:
        raw_frame, remaining_text = remaining_text.split(STOMP_NULL_TERMINATOR, 1)
        normalized = raw_frame.replace("\r\n", "\n").lstrip("\n")
        if not normalized:
            continue
        if STOMP_FRAME_SEPARATOR in normalized:
            header_block, body = normalized.split(STOMP_FRAME_SEPARATOR, 1)
        else:
            header_block = normalized
            body = ""
        header_lines = header_block.split("\n")
        command_line, *header_entries = header_lines
        headers: Dict[str, str] = {}
        for header_entry in header_entries:
            if ":" in header_entry:
                header_name, header_value = header_entry.split(":", 1)
                headers[header_name.strip()] = header_value.strip()
        frames.append(StompFrame(command=command_line.strip(), headers=headers, body=body))
    return frames, remaining_text


class StompWebSocketClient:
    """RFC 6455 WebSocket and STOMP 1.2 client using asyncio streams."""

    def __init__(
        self,
        host: str,
        port: int,
        path: str,
        is_secure: bool,
        auth_token: str,
        origin: str,
        metrics: MetricsCollector,
        track_round_events: bool = False,
        error_signal: Optional[asyncio.Event] = None,
    ):
        self.host = host
        self.port = port
        self.path = path
        self.is_secure = is_secure
        self.auth_token = auth_token
        self.origin = origin
        self.metrics = metrics
        self.track_round_events = track_round_events
        self.error_signal = error_signal
        self.reader: Optional[asyncio.StreamReader] = None
        self.writer: Optional[asyncio.StreamWriter] = None
        self.write_lock = asyncio.Lock()
        self.is_connected = False
        self.subscription_id_counter = 0
        self.stomp_buffer = ""
        self.pending_frames: List[StompFrame] = []
        self.round_event_queue: asyncio.Queue[Dict[str, Any]] = asyncio.Queue()
        self.buffered_round_events: List[Dict[str, Any]] = []
        self.signal_queue: asyncio.Queue[Dict[str, Any]] = asyncio.Queue()
        self.error_messages: List[str] = []
        self.reader_task: Optional[asyncio.Task[None]] = None
        self.heartbeat_task: Optional[asyncio.Task[None]] = None

    async def connect(self) -> None:
        start_timestamp = time.perf_counter()
        try:
            ssl_context: Optional[ssl.SSLContext] = ssl.create_default_context() if self.is_secure else None
            self.reader, self.writer = await asyncio.wait_for(
                asyncio.open_connection(self.host, self.port, ssl=ssl_context),
                timeout=DEFAULT_WEBSOCKET_TIMEOUT_SECONDS,
            )

            websocket_nonce = base64.b64encode(os.urandom(WEBSOCKET_NONCE_BYTE_LENGTH)).decode("ascii")
            handshake_lines = [
                f"GET {self.path} HTTP/1.1",
                f"Host: {self.host}:{self.port}",
                f"Origin: {self.origin}",
                "Upgrade: websocket",
                "Connection: Upgrade",
                f"Sec-WebSocket-Key: {websocket_nonce}",
                "Sec-WebSocket-Version: 13",
                f"Cookie: {ACCESS_TOKEN_COOKIE_NAME}={self.auth_token}",
                "\r\n",
            ]
            handshake_request = "\r\n".join(handshake_lines).encode("utf-8")
            async with self.write_lock:
                self.writer.write(handshake_request)
                await self.writer.drain()

            handshake_response = await asyncio.wait_for(
                self.reader.readuntil(b"\r\n\r\n"),
                timeout=DEFAULT_WEBSOCKET_TIMEOUT_SECONDS,
            )
            response_header_text = handshake_response.decode("utf-8", errors="replace")
            status_line, *unused_header_lines = response_header_text.splitlines()
            if HTTP_SWITCHING_PROTOCOLS_STATUS not in status_line:
                raise RuntimeError(f"WebSocket handshake failed: {status_line}")

            stomp_connect_body = (
                "CONNECT\n"
                "accept-version:1.1,1.2\n"
                "heart-beat:10000,10000\n"
                f"Authorization:Bearer {self.auth_token}\n\n"
                f"{STOMP_NULL_TERMINATOR}"
            )
            await self._send_masked_frame(WEBSOCKET_FIN_AND_TEXT_OPCODE, stomp_connect_body.encode("utf-8"))

            connected_frame = await self._read_single_stomp_frame()
            if connected_frame.command != STOMP_COMMAND_CONNECTED:
                raise RuntimeError(
                    f"STOMP connection failed: {connected_frame.command} {connected_frame.headers} {connected_frame.body}"
                )

            self.is_connected = True
            await self.metrics.increment_websockets()
            self.reader_task = asyncio.create_task(self._read_loop())
            self.heartbeat_task = asyncio.create_task(self._heartbeat_loop())
            duration = time.perf_counter() - start_timestamp
            await self.metrics.record_action(ACTION_STOMP_CONNECT, duration, True)
        except Exception as connection_error:
            duration = time.perf_counter() - start_timestamp
            await self.metrics.record_action(ACTION_STOMP_CONNECT, duration, False, str(connection_error))
            await self.close()
            raise

    async def subscribe(self, destination: str) -> str:
        self.subscription_id_counter += 1
        sub_identifier = f"sub-{self.subscription_id_counter}"
        frame_text = f"SUBSCRIBE\nid:{sub_identifier}\ndestination:{destination}\n\n{STOMP_NULL_TERMINATOR}"
        await self._send_masked_frame(WEBSOCKET_FIN_AND_TEXT_OPCODE, frame_text.encode("utf-8"))
        return sub_identifier

    async def send(self, destination: str, payload_json_string: str) -> None:
        frame_text = (
            f"SEND\ndestination:{destination}\ncontent-type:application/json\n\n"
            f"{payload_json_string}{STOMP_NULL_TERMINATOR}"
        )
        await self._send_masked_frame(WEBSOCKET_FIN_AND_TEXT_OPCODE, frame_text.encode("utf-8"))

    async def close(self) -> None:
        if self.is_connected:
            self.is_connected = False
            await self.metrics.decrement_websockets()
        for background_task in (self.heartbeat_task, self.reader_task):
            if background_task is not None and not background_task.done():
                background_task.cancel()
                try:
                    await background_task
                except asyncio.CancelledError:
                    pass
                except Exception:
                    pass
        self.heartbeat_task = None
        self.reader_task = None
        if self.writer is not None:
            try:
                self.writer.close()
                await self.writer.wait_closed()
            except Exception:
                pass
            self.writer = None
            self.reader = None

    async def _heartbeat_loop(self) -> None:
        while self.is_connected:
            await asyncio.sleep(STOMP_HEARTBEAT_INTERVAL_SECONDS)
            if not self.is_connected:
                break
            await self._send_masked_frame(WEBSOCKET_FIN_AND_TEXT_OPCODE, b"\n")

    async def _read_loop(self) -> None:
        try:
            while self.is_connected:
                frame = await self._read_single_stomp_frame(timeout_seconds=None)
                self._dispatch_frame(frame)
        except asyncio.CancelledError:
            raise
        except EOFError:
            if self.is_connected:
                self._record_error("WebSocket closed unexpectedly by server")
        except Exception as read_error:
            if self.is_connected:
                self._record_error(f"WebSocket read error: {read_error}")

    def _dispatch_frame(self, frame: StompFrame) -> None:
        if frame.command == STOMP_COMMAND_ERROR:
            detail = frame.headers.get(STOMP_HEADER_MESSAGE, frame.body or "STOMP ERROR")
            self._record_error(detail)
            return
        if frame.command != STOMP_COMMAND_MESSAGE:
            return
        destination = frame.headers.get(STOMP_HEADER_DESTINATION, "")
        try:
            payload: Any = json.loads(frame.body) if frame.body else {}
        except json.JSONDecodeError:
            payload = {"raw": frame.body}

        if destination.endswith("/action-error"):
            action_name = payload.get("action", "unknown") if isinstance(payload, dict) else "unknown"
            message = payload.get("message", frame.body) if isinstance(payload, dict) else frame.body
            self._record_error(f"action-error ({action_name}): {message}")
            return

        if destination.endswith("/voice-signal") or destination.endswith("/song-signal"):
            self.signal_queue.put_nowait({"destination": destination, "payload": payload})
            return

        if self.track_round_events and (destination.endswith("/round") or destination.endswith("/ended")):
            self.round_event_queue.put_nowait({"destination": destination, "payload": payload})

    def _record_error(self, message: str) -> None:
        self.error_messages.append(message)
        if self.error_signal is not None:
            self.error_signal.set()

    async def _send_masked_frame(self, first_byte: int, payload_bytes: bytes) -> None:
        async with self.write_lock:
            if self.writer is None:
                raise RuntimeError("WebSocket writer is not open")
            payload_length = len(payload_bytes)
            header_bytes = bytearray()
            header_bytes.append(first_byte)

            if payload_length <= WEBSOCKET_SHORT_PAYLOAD_LIMIT:
                header_bytes.append(WEBSOCKET_MASK_BIT | payload_length)
            elif payload_length <= WEBSOCKET_MEDIUM_PAYLOAD_LIMIT:
                header_bytes.append(WEBSOCKET_MASK_BIT | WEBSOCKET_MEDIUM_PAYLOAD_MARKER)
                header_bytes.extend(payload_length.to_bytes(WEBSOCKET_MEDIUM_LEN_BYTES, byteorder="big"))
            else:
                header_bytes.append(WEBSOCKET_MASK_BIT | WEBSOCKET_LARGE_PAYLOAD_MARKER)
                header_bytes.extend(payload_length.to_bytes(WEBSOCKET_LARGE_LEN_BYTES, byteorder="big"))

            masking_key = os.urandom(WEBSOCKET_MASKING_KEY_LENGTH)
            header_bytes.extend(masking_key)

            masked_payload = bytearray(payload_length)
            for byte_position in range(payload_length):
                key_byte = masking_key[byte_position % WEBSOCKET_MASKING_KEY_LENGTH]
                masked_payload[byte_position] = payload_bytes[byte_position] ^ key_byte

            self.writer.write(header_bytes + masked_payload)
            await self.writer.drain()

    async def _read_single_stomp_frame(self, timeout_seconds: Optional[float] = DEFAULT_WEBSOCKET_TIMEOUT_SECONDS) -> StompFrame:
        while not self.pending_frames:
            text_chunk = await self._read_websocket_text_message(timeout_seconds)
            self.stomp_buffer += text_chunk
            parsed_frames, self.stomp_buffer = parse_stomp_frames_from_buffer(self.stomp_buffer)
            self.pending_frames.extend(parsed_frames)
        next_frame, *remaining_frames = self.pending_frames
        self.pending_frames = remaining_frames
        return next_frame

    async def _read_exactly_with_deadline(self, byte_count: int, deadline: Optional[float]) -> bytes:
        if self.reader is None:
            raise RuntimeError("WebSocket reader is not open")
        read_coro = self.reader.readexactly(byte_count)
        if deadline is None:
            return await read_coro
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError("Timed out reading WebSocket frame")
        return await asyncio.wait_for(read_coro, timeout=remaining)

    async def _read_websocket_text_message(self, timeout_seconds: Optional[float]) -> str:
        if self.reader is None:
            raise RuntimeError("WebSocket reader is not open")
        deadline = time.monotonic() + timeout_seconds if timeout_seconds is not None else None
        fragment_chunks: List[bytes] = []
        while True:
            two_bytes = await self._read_exactly_with_deadline(WEBSOCKET_HEADER_BYTES_LEN, deadline)
            first_byte, second_byte = two_bytes
            is_final_fragment = (first_byte & WEBSOCKET_FIN_BIT) != 0
            opcode = first_byte & WEBSOCKET_OPCODE_MASK
            is_masked = (second_byte & WEBSOCKET_MASK_BIT) != 0
            payload_length = second_byte & WEBSOCKET_PAYLOAD_LEN_MASK

            if payload_length == WEBSOCKET_MEDIUM_PAYLOAD_MARKER:
                length_bytes = await self._read_exactly_with_deadline(WEBSOCKET_MEDIUM_LEN_BYTES, deadline)
                payload_length = int.from_bytes(length_bytes, byteorder="big")
            elif payload_length == WEBSOCKET_LARGE_PAYLOAD_MARKER:
                length_bytes = await self._read_exactly_with_deadline(WEBSOCKET_LARGE_LEN_BYTES, deadline)
                payload_length = int.from_bytes(length_bytes, byteorder="big")

            masking_key = (
                await self._read_exactly_with_deadline(WEBSOCKET_MASKING_KEY_LENGTH, deadline)
                if is_masked
                else b""
            )
            payload_data = (
                await self._read_exactly_with_deadline(payload_length, deadline)
                if payload_length > 0
                else b""
            )
            if is_masked:
                unmasked = bytearray(payload_length)
                for byte_position in range(payload_length):
                    key_byte = masking_key[byte_position % WEBSOCKET_MASKING_KEY_LENGTH]
                    unmasked[byte_position] = payload_data[byte_position] ^ key_byte
                payload_data = bytes(unmasked)

            if opcode == WEBSOCKET_OPCODE_PING:
                await self._send_masked_frame(WEBSOCKET_FIN_AND_PONG_OPCODE, payload_data)
                continue
            if opcode == WEBSOCKET_OPCODE_PONG:
                continue
            if opcode == WEBSOCKET_OPCODE_CLOSE:
                raise EOFError("WebSocket server sent close frame")
            if opcode in (WEBSOCKET_OPCODE_TEXT, WEBSOCKET_OPCODE_CONTINUATION):
                fragment_chunks.append(payload_data)
                if is_final_fragment:
                    return b"".join(fragment_chunks).decode("utf-8", errors="replace")


def compute_bet_assignments(
    session_snapshot: Dict[str, Any],
    placed_position: int,
) -> Tuple[List[Tuple[int, int]], List[int]]:
    """Assigns distinct available timeline gaps to eligible bettors and skips the rest.

    Returns (bet_assignments, skip_player_ids) where each assignment is (player_id, gap).
    """
    current_round = session_snapshot.get("currentRound") or {}
    active_player_id = current_round.get("activePlayerId")
    dj_player_id = current_round.get("djPlayerId")
    players_list = session_snapshot.get("players") or []

    active_player_record: Optional[Dict[str, Any]] = None
    for candidate in players_list:
        if candidate.get("id") == active_player_id:
            active_player_record = candidate
            break

    timeline_length = len(active_player_record.get("timeline") or []) if active_player_record else 1
    available_gaps = [
        gap_index for gap_index in range(timeline_length + 1) if gap_index != placed_position
    ]

    eligible_bettors: List[Dict[str, Any]] = [
        candidate
        for candidate in players_list
        if candidate.get("status") == "ACTIVE"
        and candidate.get("id") not in (active_player_id, dj_player_id)
        and int(candidate.get("tokenCount") or 0) > 0
    ]

    bet_assignments: List[Tuple[int, int]] = []
    skip_player_ids: List[int] = []
    for bettor_index, bettor in enumerate(eligible_bettors):
        bettor_id = int(bettor["id"])
        if bettor_index < len(available_gaps):
            bet_assignments.append((bettor_id, available_gaps[bettor_index]))
        else:
            skip_player_ids.append(bettor_id)

    return bet_assignments, skip_player_ids


async def execute_player_http_call(
    metrics: MetricsCollector,
    player: PlayerSession,
    action_name: str,
    method: str,
    url: str,
    payload_dictionary: Optional[Dict[str, Any]] = None,
    expected_status_codes: Tuple[int, ...] = (HTTP_OK, HTTP_CREATED, HTTP_NO_CONTENT),
    record_metrics: bool = True,
) -> Tuple[int, Any]:
    start_time = time.perf_counter()
    loop = asyncio.get_running_loop()
    status_code, body = await loop.run_in_executor(
        None,
        player.http_client.request,
        method,
        url,
        payload_dictionary,
    )
    duration = time.perf_counter() - start_time
    if record_metrics:
        is_success = status_code in expected_status_codes
        error_detail = None if is_success else f"HTTP {status_code}: {json.dumps(body)}"
        await metrics.record_action(action_name, duration, is_success, error_detail)
    return status_code, body


async def authenticate_player(
    player: PlayerSession,
    core_url: str,
    metrics: MetricsCollector,
    login_semaphore: asyncio.Semaphore,
) -> bool:
    """Logs in a verified player and primes the XSRF-TOKEN cookie."""
    async with login_semaphore:
        login_payload = {"email": player.email, "password": player.password}
        status_code, login_body = await execute_player_http_call(
            metrics,
            player,
            ACTION_AUTH_LOGIN,
            "POST",
            f"{core_url}/auth/login",
            login_payload,
            expected_status_codes=(HTTP_OK,),
        )
        if status_code != HTTP_OK:
            return False

        player.user_id = login_body.get("id")
        player.access_token = player.http_client.get_cookie_value(ACCESS_TOKEN_COOKIE_NAME)
        if not player.access_token or player.user_id is None:
            await metrics.record_action(
                ACTION_AUTH_LOGIN,
                0.0,
                False,
                "Login response omitted id or access_token cookie",
            )
            return False

        csrf_status, unused_csrf_body = await execute_player_http_call(
            metrics,
            player,
            ACTION_CSRF_INIT,
            "GET",
            f"{core_url}/api/groups/active",
            expected_status_codes=(HTTP_OK, HTTP_NO_CONTENT),
        )
        if csrf_status not in (HTTP_OK, HTTP_NO_CONTENT):
            return False

        if not player.http_client.get_cookie_value(CSRF_COOKIE_NAME):
            await metrics.record_action(
                ACTION_CSRF_INIT,
                0.0,
                False,
                "XSRF-TOKEN cookie was not issued on /api/groups/active",
            )
            return False
        return True


def build_simulated_ip(global_index: int) -> str:
    """Builds a deterministic RFC 2544 benchmarking IP address for a simulated player."""
    third_octet = (global_index // SIMULATED_IP_OCTET_SPAN) % SIMULATED_IP_OCTET_SPAN
    fourth_octet = (global_index % SIMULATED_IP_OCTET_SPAN) + SIMULATED_IP_MIN_OCTET
    return f"{SIMULATED_IP_PREFIX}.{third_octet}.{fourth_octet}"


def build_players_for_game(
    game_identifier: int,
    players_count: int,
    user_prefix: str,
    email_domain: str,
    password: str,
    simulate_distinct_ips: bool,
) -> List[PlayerSession]:
    """Creates PlayerSession instances mapped to deterministic seeded verified accounts."""
    players: List[PlayerSession] = []
    for player_index in range(players_count):
        global_index = (game_identifier * players_count) + player_index + 1
        username = f"{user_prefix}{global_index:03d}"
        email = f"{username}@{email_domain}"
        forwarded_ip = build_simulated_ip(global_index) if simulate_distinct_ips else None
        players.append(
            PlayerSession(
                player_index=player_index,
                global_index=global_index,
                username=username,
                email=email,
                password=password,
                http_client=PlayerHttpClient(forwarded_for_ip=forwarded_ip),
            )
        )
    return players


def discover_loadtest_playlist_id(core_url: str, admin_player: PlayerSession, minimum_songs: int) -> int:
    """Finds the seeded public playlist id or any public playlist with enough songs."""
    status_code, playlists_body = admin_player.http_client.request("GET", f"{core_url}/api/playlists/public")
    if status_code != HTTP_OK or not isinstance(playlists_body, list):
        raise RuntimeError(f"Failed to list public playlists: HTTP {status_code} {playlists_body}")

    for playlist in playlists_body:
        if playlist.get("name") == DEFAULT_PLAYLIST_NAME and int(playlist.get("songCount") or 0) >= minimum_songs:
            return int(playlist["id"])

    for playlist in playlists_body:
        if int(playlist.get("songCount") or 0) >= minimum_songs:
            return int(playlist["id"])

    raise RuntimeError(
        f"No public playlist found with at least {minimum_songs} songs. Run seed_local_data.py or pass --playlist-id."
    )


def collect_player_errors(players: List[PlayerSession]) -> List[str]:
    """Collects any STOMP ERROR or action-error messages across a game's players."""
    collected: List[str] = []
    for player in players:
        if player.stomp_client is not None and player.stomp_client.error_messages:
            for error_message in player.stomp_client.error_messages:
                collected.append(f"{player.username}: {error_message}")
    return collected


def _raise_if_stomp_error(players: List[PlayerSession], error_signal: asyncio.Event) -> None:
    if error_signal.is_set():
        errors = collect_player_errors(players)
        raise RuntimeError("; ".join(errors) if errors else "STOMP error signaled")


async def wait_for_session_event(
    observer_client: StompWebSocketClient,
    players: List[PlayerSession],
    error_signal: asyncio.Event,
    target_types: Set[str],
    timeout_seconds: float = DEFAULT_EVENT_WAIT_SECONDS,
) -> Dict[str, Any]:
    """Waits until a SessionBroadcastEvent matching target_types arrives or fails on action-error."""
    _raise_if_stomp_error(players, error_signal)

    for buffered_index, buffered_payload in enumerate(observer_client.buffered_round_events):
        if buffered_payload.get("type") in target_types:
            return observer_client.buffered_round_events.pop(buffered_index)

    deadline = time.monotonic() + timeout_seconds
    while True:
        _raise_if_stomp_error(players, error_signal)

        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError(f"Timed out waiting for session event in {sorted(target_types)}")

        queue_task = asyncio.create_task(observer_client.round_event_queue.get())
        error_task = asyncio.create_task(error_signal.wait())
        done_tasks, pending_tasks = await asyncio.wait(
            {queue_task, error_task},
            timeout=remaining,
            return_when=asyncio.FIRST_COMPLETED,
        )
        for pending_task in pending_tasks:
            pending_task.cancel()
            try:
                await pending_task
            except asyncio.CancelledError:
                pass

        if not done_tasks:
            raise TimeoutError(f"Timed out waiting for session event in {sorted(target_types)}")

        if error_task in done_tasks and error_signal.is_set():
            errors = collect_player_errors(players)
            raise RuntimeError("; ".join(errors) if errors else "STOMP error signaled")

        envelope = queue_task.result()
        payload = envelope.get("payload")
        if not isinstance(payload, dict):
            continue
        event_type = payload.get("type")
        if event_type in target_types:
            return payload
        if event_type not in ("PLACEMENT_PREVIEW", "ROUND_STARTED"):
            observer_client.buffered_round_events.append(payload)


async def wait_for_relayed_signal(
    target_client: StompWebSocketClient,
    players: List[PlayerSession],
    error_signal: asyncio.Event,
    expected_sender_id: int,
    timeout_seconds: float = DEFAULT_EVENT_WAIT_SECONDS,
) -> Dict[str, Any]:
    """Waits for a relayed WebRTC signal from expected_sender_id on the recipient queue."""
    deadline = time.monotonic() + timeout_seconds
    while True:
        if error_signal.is_set():
            errors = collect_player_errors(players)
            raise RuntimeError("; ".join(errors) if errors else "STOMP error signaled")

        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError(f"Timed out waiting for WebRTC signal from user {expected_sender_id}")

        queue_task = asyncio.create_task(target_client.signal_queue.get())
        error_task = asyncio.create_task(error_signal.wait())
        done_tasks, pending_tasks = await asyncio.wait(
            {queue_task, error_task},
            timeout=remaining,
            return_when=asyncio.FIRST_COMPLETED,
        )
        for pending_task in pending_tasks:
            pending_task.cancel()
            try:
                await pending_task
            except asyncio.CancelledError:
                pass

        if not done_tasks:
            raise TimeoutError(f"Timed out waiting for WebRTC signal from user {expected_sender_id}")

        if error_task in done_tasks and error_signal.is_set():
            errors = collect_player_errors(players)
            raise RuntimeError("; ".join(errors) if errors else "STOMP error signaled")

        envelope = queue_task.result()
        payload = envelope.get("payload")
        if isinstance(payload, dict) and payload.get("senderUserId") == expected_sender_id:
            return payload


async def simulate_single_game(
    players: List[PlayerSession],
    rounds_count: int,
    core_url: str,
    frontend_origin: str,
    playlist_id: int,
    allow_admission_503: bool,
    metrics: MetricsCollector,
) -> None:
    """Runs one authenticated group of players through lobby, audio check, STOMP, and rounds."""
    parsed_core = urllib.parse.urlparse(core_url)
    websocket_host = parsed_core.hostname or "localhost"
    is_secure_websocket = parsed_core.scheme == "https"
    websocket_port = parsed_core.port or (HTTPS_PORT_DEFAULT if is_secure_websocket else HTTP_PORT_DEFAULT)

    admin_player, *member_players = players
    error_signal = asyncio.Event()
    group_id: Optional[int] = None
    session_id: Optional[int] = None

    try:
        status_code, group_response = await execute_player_http_call(
            metrics,
            admin_player,
            ACTION_GROUP_CREATE,
            "POST",
            f"{core_url}/api/groups",
            {"replaceCurrentGroup": True},
            expected_status_codes=(HTTP_OK, HTTP_CREATED),
        )
        if status_code not in (HTTP_OK, HTTP_CREATED):
            return

        group_id = int(group_response["id"])
        join_code = group_response["joinCode"]

        settings_payload = {
            "playlistIds": [playlist_id],
            "winConditionCardCount": DEFAULT_WIN_CONDITION_CARDS,
        }
        status_code, unused_response_body = await execute_player_http_call(
            metrics,
            admin_player,
            ACTION_GROUP_SETTINGS,
            "PATCH",
            f"{core_url}/api/groups/{group_id}/settings",
            settings_payload,
            expected_status_codes=(HTTP_OK,),
        )
        if status_code != HTTP_OK:
            return

        for member_player in member_players:
            status_code, unused_response_body = await execute_player_http_call(
                metrics,
                member_player,
                ACTION_GROUP_JOIN,
                "POST",
                f"{core_url}/api/groups/join",
                {"joinCode": join_code, "replaceCurrentGroup": True},
                expected_status_codes=(HTTP_OK, HTTP_CREATED),
            )
            if status_code not in (HTTP_OK, HTTP_CREATED):
                return

        for player in players:
            status_code, unused_response_body = await execute_player_http_call(
                metrics,
                player,
                ACTION_AUDIO_CAPABILITY,
                "POST",
                f"{core_url}/api/groups/{group_id}/audio-capability",
                {"canShareAudio": True},
                expected_status_codes=(HTTP_NO_CONTENT,),
            )
            if status_code != HTTP_NO_CONTENT:
                return

        for player_position, player in enumerate(players):
            client = StompWebSocketClient(
                host=websocket_host,
                port=websocket_port,
                path="/ws",
                is_secure=is_secure_websocket,
                auth_token=player.access_token or "",
                origin=frontend_origin,
                metrics=metrics,
                track_round_events=(player_position == 0),
                error_signal=error_signal,
            )
            await client.connect()
            await client.subscribe(f"/topic/groups/{group_id}/membership")
            await client.subscribe(f"/topic/groups/{group_id}/settings")
            await client.subscribe(f"/topic/groups/{group_id}/voice")
            await client.subscribe(f"/user/queue/groups/{group_id}/voice-signal")
            player.stomp_client = client

        await asyncio.sleep(POST_SUBSCRIBE_SETTLE_SECONDS)

        for sender_index in range(min(2, len(players))):
            sender_player = players[sender_index]
            target_player = players[(sender_index + 1) % len(players)]
            if sender_player.stomp_client is None or target_player.stomp_client is None:
                return
            voice_signal_payload = {
                "type": "OFFER",
                "targetMemberUserId": target_player.user_id,
                "payload": '{"sdp":"loadtest-voice-offer"}',
            }
            start_signal_time = time.perf_counter()
            try:
                await sender_player.stomp_client.send(
                    f"/app/groups/{group_id}/voice/signal",
                    json.dumps(voice_signal_payload),
                )
                await wait_for_relayed_signal(
                    target_player.stomp_client,
                    players,
                    error_signal,
                    int(sender_player.user_id),
                )
                signal_duration = time.perf_counter() - start_signal_time
                await metrics.record_action(ACTION_VOICE_SIGNALING, signal_duration, True)
            except Exception as signal_exception:
                signal_duration = time.perf_counter() - start_signal_time
                await metrics.record_action(ACTION_VOICE_SIGNALING, signal_duration, False, str(signal_exception))
                return

        allowed_start_codes = (HTTP_OK, HTTP_SERVICE_UNAVAILABLE) if allow_admission_503 else (HTTP_OK,)
        status_code, unused_response_body = await execute_player_http_call(
            metrics,
            admin_player,
            ACTION_AUDIO_CHECK_START,
            "POST",
            f"{core_url}/api/groups/{group_id}/start-session",
            expected_status_codes=allowed_start_codes,
        )
        if status_code == HTTP_SERVICE_UNAVAILABLE:
            await metrics.record_admission_rejection()
            return
        if status_code != HTTP_OK:
            return

        for player in players:
            status_code, unused_response_body = await execute_player_http_call(
                metrics,
                player,
                ACTION_AUDIO_CHECK_STATUS,
                "POST",
                f"{core_url}/api/groups/{group_id}/audio-check/status",
                {"status": "OK", "captureId": f"loadtest-capture-{player.user_id}"},
                expected_status_codes=(HTTP_OK,),
            )
            if status_code != HTTP_OK:
                return

        status_code, unused_response_body = await execute_player_http_call(
            metrics,
            admin_player,
            ACTION_SESSION_START,
            "POST",
            f"{core_url}/api/groups/{group_id}/audio-check/start",
            expected_status_codes=allowed_start_codes,
        )
        if status_code == HTTP_SERVICE_UNAVAILABLE:
            await metrics.record_admission_rejection()
            return
        if status_code != HTTP_OK:
            return

        status_code, session_data = await execute_player_http_call(
            metrics,
            admin_player,
            ACTION_SESSION_QUERY_ACTIVE,
            "GET",
            f"{core_url}/api/sessions/groups/{group_id}/active",
            expected_status_codes=(HTTP_OK,),
        )
        if status_code != HTTP_OK or not session_data.get("id"):
            return

        session_id = int(session_data["id"])
        for player in players:
            if player.stomp_client is None:
                return
            await player.stomp_client.subscribe(f"/topic/sessions/{session_id}/round")
            await player.stomp_client.subscribe(f"/topic/sessions/{session_id}/ended")
            await player.stomp_client.subscribe(f"/user/queue/sessions/{session_id}/action-error")
            await player.stomp_client.subscribe(f"/user/queue/sessions/{session_id}/song-signal")

        await asyncio.sleep(POST_SUBSCRIBE_SETTLE_SECONDS)

        observer_client = admin_player.stomp_client
        if observer_client is None:
            return

        players_by_user_id: Dict[int, PlayerSession] = {
            int(player.user_id): player for player in players if player.user_id is not None
        }
        player_session_by_id: Dict[int, PlayerSession] = {
            int(player_record["id"]): players_by_user_id[int(player_record["userId"])]
            for player_record in session_data.get("players", [])
        }

        latest_session_snapshot = session_data
        for round_index in range(rounds_count):
            current_round = latest_session_snapshot.get("currentRound") or {}
            dj_player_id = int(current_round["djPlayerId"])
            active_player_id = int(current_round["activePlayerId"])
            dj_player = player_session_by_id[dj_player_id]
            active_player = player_session_by_id[active_player_id]

            link_status, unused_link_body = await execute_player_http_call(
                metrics,
                dj_player,
                ACTION_SESSION_LINK_OUT,
                "GET",
                f"{core_url}/api/sessions/{session_id}/link-out",
                expected_status_codes=(HTTP_OK,),
            )
            if link_status != HTTP_OK:
                return

            song_recipient = next(
                candidate for candidate in players if candidate.user_id != dj_player.user_id
            )
            if dj_player.stomp_client is None or song_recipient.stomp_client is None:
                return
            song_signal_payload = {
                "type": "OFFER",
                "targetMemberUserId": song_recipient.user_id,
                "payload": '{"sdp":"loadtest-song-offer"}',
            }
            start_song_signal = time.perf_counter()
            try:
                await dj_player.stomp_client.send(
                    f"/app/sessions/{session_id}/song/signal",
                    json.dumps(song_signal_payload),
                )
                await wait_for_relayed_signal(
                    song_recipient.stomp_client,
                    players,
                    error_signal,
                    int(dj_player.user_id),
                )
                song_duration = time.perf_counter() - start_song_signal
                await metrics.record_action(ACTION_SONG_SIGNALING, song_duration, True)
            except Exception as song_exception:
                song_duration = time.perf_counter() - start_song_signal
                await metrics.record_action(ACTION_SONG_SIGNALING, song_duration, False, str(song_exception))
                return

            if active_player.stomp_client is None:
                return
            preview_payload = {"position": 0, "x": 0.5, "y": 0.5, "phase": PREVIEW_PHASE_DRAGGING}
            await active_player.stomp_client.send(
                f"/app/sessions/{session_id}/preview",
                json.dumps(preview_payload),
            )

            placed_position = 0
            start_placement = time.perf_counter()
            try:
                await active_player.stomp_client.send(
                    f"/app/sessions/{session_id}/place",
                    json.dumps({"position": placed_position}),
                )
                await wait_for_session_event(
                    observer_client,
                    players,
                    error_signal,
                    {SESSION_EVENT_GUESS_LOCKED},
                )
                placement_duration = time.perf_counter() - start_placement
                await metrics.record_action(ACTION_CARD_PLACEMENT, placement_duration, True)
            except Exception as placement_exception:
                placement_duration = time.perf_counter() - start_placement
                await metrics.record_action(
                    ACTION_CARD_PLACEMENT,
                    placement_duration,
                    False,
                    str(placement_exception),
                )
                return

            betting_or_reveal_event = await wait_for_session_event(
                observer_client,
                players,
                error_signal,
                {SESSION_EVENT_BETTING_OPENED, SESSION_EVENT_REVEAL_TRIGGERED},
            )

            if betting_or_reveal_event.get("type") == SESSION_EVENT_BETTING_OPENED:
                betting_session = betting_or_reveal_event.get("session") or latest_session_snapshot
                bet_assignments, skip_player_ids = compute_bet_assignments(betting_session, placed_position)

                for bettor_player_id, gap_index in bet_assignments:
                    bettor_session = player_session_by_id[bettor_player_id]
                    if bettor_session.stomp_client is None:
                        return
                    start_bet = time.perf_counter()
                    try:
                        await bettor_session.stomp_client.send(
                            f"/app/sessions/{session_id}/bet",
                            json.dumps({"position": gap_index}),
                        )
                        await wait_for_session_event(
                            observer_client,
                            players,
                            error_signal,
                            {SESSION_EVENT_BET_PLACED},
                        )
                        bet_duration = time.perf_counter() - start_bet
                        await metrics.record_action(ACTION_BET_PLACEMENT, bet_duration, True)
                    except Exception as bet_exception:
                        bet_duration = time.perf_counter() - start_bet
                        await metrics.record_action(ACTION_BET_PLACEMENT, bet_duration, False, str(bet_exception))
                        return

                for skip_player_id in skip_player_ids:
                    skip_session = player_session_by_id[skip_player_id]
                    if skip_session.stomp_client is None:
                        return
                    start_skip = time.perf_counter()
                    try:
                        await skip_session.stomp_client.send(
                            f"/app/sessions/{session_id}/skip-betting",
                            "{}",
                        )
                        await wait_for_session_event(
                            observer_client,
                            players,
                            error_signal,
                            {SESSION_EVENT_BETTING_SKIP_VOTED},
                        )
                        skip_duration = time.perf_counter() - start_skip
                        await metrics.record_action(ACTION_BET_SKIP, skip_duration, True)
                    except Exception as skip_exception:
                        skip_duration = time.perf_counter() - start_skip
                        await metrics.record_action(ACTION_BET_SKIP, skip_duration, False, str(skip_exception))
                        return

                await wait_for_session_event(
                    observer_client,
                    players,
                    error_signal,
                    {SESSION_EVENT_REVEAL_TRIGGERED},
                )

            await wait_for_session_event(
                observer_client,
                players,
                error_signal,
                {SESSION_EVENT_ROUND_SCORED},
            )

            if round_index + 1 < rounds_count:
                advance_event = await wait_for_session_event(
                    observer_client,
                    players,
                    error_signal,
                    {SESSION_EVENT_NEXT_ROUND, SESSION_EVENT_SESSION_ENDED},
                )
                if advance_event.get("type") == SESSION_EVENT_SESSION_ENDED:
                    break
                next_snapshot = advance_event.get("session")
                if isinstance(next_snapshot, dict):
                    latest_session_snapshot = next_snapshot
    finally:
        for player in players:
            if player.stomp_client is not None:
                await player.stomp_client.close()
        if session_id is not None:
            for player in players:
                leave_status, leave_body = await execute_player_http_call(
                    metrics,
                    player,
                    ACTION_SESSION_LEAVE,
                    "POST",
                    f"{core_url}/api/sessions/{session_id}/leave",
                    expected_status_codes=(HTTP_NO_CONTENT, HTTP_NOT_FOUND, HTTP_CONFLICT),
                    record_metrics=(player.player_index == 0),
                )
                if player.player_index != 0 and leave_status not in (
                    HTTP_NO_CONTENT,
                    HTTP_NOT_FOUND,
                    HTTP_CONFLICT,
                ):
                    await metrics.record_action(
                        ACTION_SESSION_LEAVE,
                        0.0,
                        False,
                        f"{player.username}: HTTP {leave_status}: {json.dumps(leave_body)}",
                    )
        elif group_id is not None:
            for player in players:
                leave_status, leave_body = await execute_player_http_call(
                    metrics,
                    player,
                    ACTION_SESSION_LEAVE,
                    "POST",
                    f"{core_url}/api/groups/{group_id}/leave",
                    expected_status_codes=(HTTP_NO_CONTENT, HTTP_NOT_FOUND, HTTP_CONFLICT),
                    record_metrics=False,
                )
                if leave_status not in (HTTP_NO_CONTENT, HTTP_NOT_FOUND, HTTP_CONFLICT):
                    await metrics.record_action(
                        ACTION_SESSION_LEAVE,
                        0.0,
                        False,
                        f"{player.username}: HTTP {leave_status}: {json.dumps(leave_body)}",
                    )


def parse_prometheus_metrics(prometheus_text: str) -> Dict[str, Any]:
    """Parses Actuator Prometheus text output for CPU, JVM heap/non-heap, threads, and HikariCP."""
    process_cpu_ratio: Optional[float] = None
    system_cpu_ratio: Optional[float] = None
    heap_used_bytes = 0.0
    heap_max_bytes = 0.0
    nonheap_used_bytes = 0.0
    live_threads: Optional[float] = None
    hikari_active = 0.0
    hikari_pending = 0.0
    saw_heap_used = False
    saw_heap_max = False
    saw_nonheap_used = False
    saw_hikari = False

    for raw_line in prometheus_text.splitlines():
        stripped_line = raw_line.strip()
        if not stripped_line or stripped_line.startswith("#"):
            continue
        match = PROMETHEUS_METRIC_LINE_PATTERN.match(stripped_line)
        if not match:
            continue
        metric_name = match.group("metric_name")
        labels_text = match.group("labels") or ""
        raw_value = match.group("value")
        try:
            numeric_value = float(raw_value)
        except ValueError:
            continue
        if math.isnan(numeric_value) or math.isinf(numeric_value):
            continue

        area_match = PROMETHEUS_AREA_LABEL_PATTERN.search(labels_text)
        area_value = area_match.group("area") if area_match else ""

        if metric_name == "process_cpu_usage":
            process_cpu_ratio = numeric_value
        elif metric_name == "system_cpu_usage":
            system_cpu_ratio = numeric_value
        elif metric_name == "jvm_memory_used_bytes":
            if area_value == "heap":
                heap_used_bytes += numeric_value
                saw_heap_used = True
            elif area_value == "nonheap":
                nonheap_used_bytes += numeric_value
                saw_nonheap_used = True
        elif metric_name == "jvm_memory_max_bytes":
            if area_value == "heap" and numeric_value > 0:
                heap_max_bytes += numeric_value
                saw_heap_max = True
        elif metric_name == "jvm_threads_live_threads":
            live_threads = numeric_value
        elif metric_name == "hikaricp_connections_active":
            hikari_active += numeric_value
            saw_hikari = True
        elif metric_name == "hikaricp_connections_pending":
            hikari_pending += numeric_value
            saw_hikari = True

    return {
        "process_cpu_percent": round(process_cpu_ratio * PERCENTAGE_MULTIPLIER, 2)
        if process_cpu_ratio is not None
        else None,
        "system_cpu_percent": round(system_cpu_ratio * PERCENTAGE_MULTIPLIER, 2)
        if system_cpu_ratio is not None
        else None,
        "heap_used_mib": round(heap_used_bytes / MEBIBYTE_DIVISOR, 1) if saw_heap_used else None,
        "heap_max_mib": round(heap_max_bytes / MEBIBYTE_DIVISOR, 1) if saw_heap_max else None,
        "nonheap_used_mib": round(nonheap_used_bytes / MEBIBYTE_DIVISOR, 1) if saw_nonheap_used else None,
        "live_threads": int(live_threads) if live_threads is not None else None,
        "hikari_active": int(hikari_active) if saw_hikari else None,
        "hikari_pending": int(hikari_pending) if saw_hikari else None,
    }


def fetch_text_endpoint(url: str, timeout_seconds: float = DEFAULT_HTTP_TIMEOUT_SECONDS) -> Tuple[int, str]:
    """Fetches a plain-text HTTP endpoint such as /actuator/prometheus."""
    request_object = urllib.request.Request(url, method="GET")
    try:
        with urllib.request.urlopen(request_object, timeout=timeout_seconds) as response:
            return response.getcode(), response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as http_error:
        return http_error.code, http_error.read().decode("utf-8", errors="replace")
    except Exception as fetch_error:
        return 0, str(fetch_error)


def fetch_json_endpoint(url: str, timeout_seconds: float = DEFAULT_HTTP_TIMEOUT_SECONDS) -> Tuple[int, Dict[str, Any]]:
    """Fetches a JSON HTTP endpoint such as AI /health."""
    status_code, response_text = fetch_text_endpoint(url, timeout_seconds=timeout_seconds)
    if status_code == 0:
        return 0, {"error": response_text}
    try:
        return status_code, json.loads(response_text) if response_text else {}
    except json.JSONDecodeError:
        return status_code, {"raw": response_text}


def query_system_metrics(management_url: str, ai_url: str) -> Dict[str, Any]:
    """Scrapes Core Prometheus metrics from management port and checks AI /health."""
    status_code, prometheus_text = fetch_text_endpoint(f"{management_url}/actuator/prometheus")
    parsed_core = parse_prometheus_metrics(prometheus_text) if status_code == HTTP_OK else {}

    ai_status_code, ai_health = fetch_json_endpoint(f"{ai_url}/health")
    ai_status = ai_health.get("status", "ok") if ai_status_code == HTTP_OK else "offline_or_unreachable"

    return {
        "prometheus_status": status_code,
        "core_process_cpu_percent": parsed_core.get("process_cpu_percent"),
        "core_system_cpu_percent": parsed_core.get("system_cpu_percent"),
        "core_heap_used_mib": parsed_core.get("heap_used_mib"),
        "core_heap_max_mib": parsed_core.get("heap_max_mib"),
        "core_nonheap_used_mib": parsed_core.get("nonheap_used_mib"),
        "core_live_threads": parsed_core.get("live_threads"),
        "core_hikari_active": parsed_core.get("hikari_active"),
        "core_hikari_pending": parsed_core.get("hikari_pending"),
        "ai_status": ai_status,
    }


def merge_peak_metrics(samples: List[Dict[str, Any]], final_snapshot: Dict[str, Any]) -> Dict[str, Any]:
    """Computes peak observed values across periodic Prometheus scrapes plus final values."""
    all_snapshots = [*samples, final_snapshot]

    def max_numeric(field_name: str) -> Optional[float]:
        values = [snapshot[field_name] for snapshot in all_snapshots if snapshot.get(field_name) is not None]
        return max(values) if values else None

    return {
        **final_snapshot,
        "peak_process_cpu_percent": max_numeric("core_process_cpu_percent"),
        "peak_system_cpu_percent": max_numeric("core_system_cpu_percent"),
        "peak_heap_used_mib": max_numeric("core_heap_used_mib"),
        "peak_live_threads": max_numeric("core_live_threads"),
        "peak_hikari_active": max_numeric("core_hikari_active"),
        "peak_hikari_pending": max_numeric("core_hikari_pending"),
    }


async def sample_prometheus_during_run(
    management_url: str,
    ai_url: str,
    stop_event: asyncio.Event,
    samples: List[Dict[str, Any]],
) -> None:
    """Periodically scrapes /actuator/prometheus while concurrent games are running."""
    loop = asyncio.get_running_loop()
    while not stop_event.is_set():
        snapshot = await loop.run_in_executor(None, query_system_metrics, management_url, ai_url)
        samples.append(snapshot)
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=DEFAULT_METRICS_SAMPLE_INTERVAL_SECONDS)
        except asyncio.TimeoutError:
            pass


def calculate_percentile(sorted_values: List[float], percentile: float) -> float:
    if not sorted_values:
        return 0.0
    index_position = (len(sorted_values) - 1) * (percentile / PERCENTAGE_MULTIPLIER)
    lower_index = math.floor(index_position)
    upper_index = math.ceil(index_position)
    if lower_index == upper_index:
        return sorted_values[int(index_position)]
    lower_value = sorted_values[lower_index]
    upper_value = sorted_values[upper_index]
    return lower_value + (upper_value - lower_value) * (index_position - lower_index)


def format_metric(value: Optional[Any], suffix: str = "") -> str:
    if value is None:
        return "N/A"
    return f"{value}{suffix}"


def print_summary_report(
    games_count: int,
    players_per_game: int,
    duration_seconds: float,
    metrics: MetricsCollector,
    system_metrics: Dict[str, Any],
) -> Dict[str, Any]:
    total_players = games_count * players_per_game
    header_separator = "=" * REPORT_SEPARATOR_WIDTH
    section_separator = "-" * REPORT_SEPARATOR_WIDTH

    print(header_separator)
    print("HITTIGUESS LOAD TEST SUMMARY REPORT")
    print(header_separator)
    print(f"Concurrent Games:         {games_count}")
    print(f"Players Per Game:         {players_per_game}")
    print(f"Total Simulated Users:    {total_players}")
    print(f"Gameplay Execution Time:  {duration_seconds:.2f} seconds")
    print(f"Peak Active WebSockets:   {metrics.peak_websockets}")
    print(f"Actions Succeeded:        {metrics.total_actions_succeeded}")
    print(f"Actions Failed:           {metrics.total_actions_failed}")
    print(f"Admission 503 Rejections: {metrics.admission_limit_rejections}")
    print(section_separator)
    print("SYSTEM RESOURCE UTILIZATION (ACTUATOR PROMETHEUS & AI HEALTH):")
    print(
        "Core Process CPU (peak/end): "
        f"{format_metric(system_metrics.get('peak_process_cpu_percent'), '%')} / "
        f"{format_metric(system_metrics.get('core_process_cpu_percent'), '%')}"
    )
    print(
        "Core System CPU (peak/end):  "
        f"{format_metric(system_metrics.get('peak_system_cpu_percent'), '%')} / "
        f"{format_metric(system_metrics.get('core_system_cpu_percent'), '%')}"
    )
    print(
        "Core Heap Used (peak/end):   "
        f"{format_metric(system_metrics.get('peak_heap_used_mib'), ' MiB')} / "
        f"{format_metric(system_metrics.get('core_heap_used_mib'), ' MiB')} "
        f"(max {format_metric(system_metrics.get('core_heap_max_mib'), ' MiB')})"
    )
    print(f"Core Non-Heap Used (end):    {format_metric(system_metrics.get('core_nonheap_used_mib'), ' MiB')}")
    print(
        "Core Live Threads (peak):    "
        f"{format_metric(system_metrics.get('peak_live_threads'))}"
    )
    print(
        "HikariCP Active/Pending:     "
        f"{format_metric(system_metrics.get('peak_hikari_active'))} / "
        f"{format_metric(system_metrics.get('peak_hikari_pending'))}"
    )
    print(f"AI Service Health:           {system_metrics.get('ai_status', 'N/A')}")
    print(section_separator)
    print(
        f"{'Action':<24} {'Count':<7} {'Min(ms)':<9} {'Mean(ms)':<9} "
        f"{'p50(ms)':<9} {'p95(ms)':<9} {'p99(ms)':<9} {'Max(ms)':<9}"
    )
    print(section_separator)

    actions_summary: Dict[str, Any] = {}
    for action_name, latencies in sorted(metrics.latencies_by_action.items()):
        sorted_latencies = sorted(latencies)
        action_count = len(sorted_latencies)
        minimum_latency, *unused_middle_latencies, maximum_latency = (
            sorted_latencies
            if len(sorted_latencies) > 1
            else (next(iter(sorted_latencies)), next(iter(sorted_latencies)))
        )
        mean_latency = sum(sorted_latencies) / action_count
        p50_latency = calculate_percentile(sorted_latencies, PERCENTILE_FIFTIETH)
        p95_latency = calculate_percentile(sorted_latencies, PERCENTILE_NINETY_FIFTH)
        p99_latency = calculate_percentile(sorted_latencies, PERCENTILE_NINETY_NINTH)

        actions_summary[action_name] = {
            "count": action_count,
            "min_ms": round(minimum_latency, 2),
            "mean_ms": round(mean_latency, 2),
            "p50_ms": round(p50_latency, 2),
            "p95_ms": round(p95_latency, 2),
            "p99_ms": round(p99_latency, 2),
            "max_ms": round(maximum_latency, 2),
        }

        print(
            f"{action_name:<24} {action_count:<7} {minimum_latency:<9.1f} {mean_latency:<9.1f} "
            f"{p50_latency:<9.1f} {p95_latency:<9.1f} {p99_latency:<9.1f} {maximum_latency:<9.1f}"
        )

    if metrics.error_messages:
        print(section_separator)
        print("ERRORS:")
        for error_entry in metrics.error_messages:
            print(f"  - {error_entry}")

    print(header_separator)

    return {
        "concurrency": {
            "games_count": games_count,
            "players_per_game": players_per_game,
            "total_players": total_players,
        },
        "duration_seconds": round(duration_seconds, 2),
        "active_websockets_peak": metrics.peak_websockets,
        "actions_succeeded": metrics.total_actions_succeeded,
        "actions_failed": metrics.total_actions_failed,
        "admission_limit_rejections": metrics.admission_limit_rejections,
        "system_metrics": system_metrics,
        "actions": actions_summary,
        "errors": metrics.error_messages,
    }


async def run_mock_dry_run(arguments: argparse.Namespace, metrics: MetricsCollector) -> Dict[str, Any]:
    """Generates synthetic percentile validation metrics without calling live servers."""
    print("Executing dry-run client simulation...")
    for _game_index in range(arguments.games):
        for _player_index in range(arguments.players_per_game):
            await metrics.record_action(ACTION_AUTH_LOGIN, 0.025, True)
            await metrics.record_action(ACTION_CSRF_INIT, 0.004, True)
        await metrics.record_action(ACTION_GROUP_CREATE, 0.020, True)
        await metrics.record_action(ACTION_GROUP_SETTINGS, 0.015, True)
        for _join_index in range(arguments.players_per_game - 1):
            await metrics.record_action(ACTION_GROUP_JOIN, 0.015, True)
        for _player_index in range(arguments.players_per_game):
            await metrics.record_action(ACTION_AUDIO_CAPABILITY, 0.010, True)
            await metrics.increment_websockets()
            await metrics.record_action(ACTION_STOMP_CONNECT, 0.010, True)
        await metrics.record_action(ACTION_VOICE_SIGNALING, 0.006, True)
        await metrics.record_action(ACTION_AUDIO_CHECK_START, 0.020, True)
        for _player_index in range(arguments.players_per_game):
            await metrics.record_action(ACTION_AUDIO_CHECK_STATUS, 0.012, True)
        await metrics.record_action(ACTION_SESSION_START, 0.045, True)
        await metrics.record_action(ACTION_SESSION_QUERY_ACTIVE, 0.010, True)
        for _round_index in range(arguments.rounds):
            await metrics.record_action(ACTION_SESSION_LINK_OUT, 0.008, True)
            await metrics.record_action(ACTION_SONG_SIGNALING, 0.006, True)
            await metrics.record_action(ACTION_CARD_PLACEMENT, 0.012, True)
            await metrics.record_action(ACTION_BET_PLACEMENT, 0.012, True)
            await metrics.record_action(ACTION_BET_SKIP, 0.008, True)
        await metrics.record_action(ACTION_SESSION_LEAVE, 0.015, True)

    return {
        "prometheus_status": HTTP_OK,
        "core_process_cpu_percent": 12.5,
        "peak_process_cpu_percent": 18.0,
        "core_system_cpu_percent": 15.0,
        "peak_system_cpu_percent": 22.0,
        "core_heap_used_mib": 320.0,
        "peak_heap_used_mib": 384.0,
        "core_heap_max_mib": 1536.0,
        "core_nonheap_used_mib": 110.0,
        "core_live_threads": 42,
        "peak_live_threads": 48,
        "core_hikari_active": 1,
        "peak_hikari_active": 4,
        "core_hikari_pending": 0,
        "peak_hikari_pending": 0,
        "ai_status": "dry_run",
    }


async def main_async() -> int:
    parser = argparse.ArgumentParser(description="Hittiguess core and AI load test runner")
    parser.add_argument("--games", type=int, default=DEFAULT_GAMES_COUNT, help="Number of concurrent games")
    parser.add_argument(
        "--players-per-game",
        type=int,
        default=DEFAULT_PLAYERS_PER_GAME,
        help="Players per game (4 to 8)",
    )
    parser.add_argument("--rounds", type=int, default=DEFAULT_ROUNDS_COUNT, help="Gameplay rounds to simulate")
    parser.add_argument("--core-url", type=str, default=DEFAULT_CORE_URL, help="Base URL of hittiguess-core")
    parser.add_argument(
        "--management-url",
        type=str,
        default=DEFAULT_MANAGEMENT_URL,
        help="Management base URL exposing /actuator/prometheus",
    )
    parser.add_argument("--ai-url", type=str, default=DEFAULT_AI_URL, help="Base URL of hittiguess-ai")
    parser.add_argument("--origin", type=str, default=DEFAULT_FRONTEND_ORIGIN, help="WebSocket Origin header")
    parser.add_argument("--playlist-id", type=int, default=None, help="Playlist id for group settings")
    parser.add_argument("--user-prefix", type=str, default=DEFAULT_USER_PREFIX, help="Seeded username prefix")
    parser.add_argument("--email-domain", type=str, default=DEFAULT_USER_EMAIL_DOMAIN, help="Seeded email domain")
    parser.add_argument("--password", type=str, default=DEFAULT_PASSWORD, help="Seeded account password")
    parser.add_argument(
        "--login-concurrency",
        type=int,
        default=DEFAULT_LOGIN_CONCURRENCY,
        help="Maximum concurrent pre-game login requests",
    )
    parser.add_argument(
        "--simulate-distinct-ips",
        action="store_true",
        help="Send distinct X-Forwarded-For benchmarking IPs per player for multi-game local runs",
    )
    parser.add_argument(
        "--allow-admission-503",
        action="store_true",
        help="Treat HTTP 503 admission capacity responses as expected",
    )
    parser.add_argument("--report-json", type=str, default=None, help="Optional output JSON report path")
    parser.add_argument(
        "--mock-dry-run",
        action="store_true",
        help="Simulate metrics without contacting live servers",
    )

    arguments = parser.parse_args()

    if arguments.players_per_game < MINIMUM_PLAYERS_PER_GAME or arguments.players_per_game > MAXIMUM_PLAYERS_PER_GAME:
        print(
            f"Error: --players-per-game must be between {MINIMUM_PLAYERS_PER_GAME} and {MAXIMUM_PLAYERS_PER_GAME}",
            file=sys.stderr,
        )
        return 1

    metrics = MetricsCollector()

    if arguments.mock_dry_run:
        start_time = time.perf_counter()
        system_metrics = await run_mock_dry_run(arguments, metrics)
        duration = time.perf_counter() - start_time
    else:
        core_url = arguments.core_url.rstrip("/")
        management_url = arguments.management_url.rstrip("/")
        ai_url = arguments.ai_url.rstrip("/")

        game_rosters = [
            build_players_for_game(
                game_identifier,
                arguments.players_per_game,
                arguments.user_prefix,
                arguments.email_domain,
                arguments.password,
                arguments.simulate_distinct_ips,
            )
            for game_identifier in range(arguments.games)
        ]

        login_semaphore = asyncio.Semaphore(max(1, arguments.login_concurrency))
        login_tasks = [
            authenticate_player(player, core_url, metrics, login_semaphore)
            for roster in game_rosters
            for player in roster
        ]
        login_outcomes = await asyncio.gather(*login_tasks)
        if not all(login_outcomes):
            system_metrics = query_system_metrics(management_url, ai_url)
            print_summary_report(arguments.games, arguments.players_per_game, 0.0, metrics, system_metrics)
            return 1

        first_roster, *unused_other_rosters = game_rosters
        first_admin, *unused_other_players = first_roster
        required_songs = arguments.players_per_game * DEFAULT_WIN_CONDITION_CARDS
        playlist_id = (
            arguments.playlist_id
            if arguments.playlist_id is not None
            else discover_loadtest_playlist_id(core_url, first_admin, required_songs)
        )

        stop_sampling = asyncio.Event()
        prometheus_samples: List[Dict[str, Any]] = []
        sampler_task = asyncio.create_task(
            sample_prometheus_during_run(management_url, ai_url, stop_sampling, prometheus_samples)
        )

        gameplay_start_time = time.perf_counter()
        try:
            game_tasks = [
                simulate_single_game(
                    roster,
                    arguments.rounds,
                    core_url,
                    arguments.origin,
                    playlist_id,
                    arguments.allow_admission_503,
                    metrics,
                )
                for roster in game_rosters
            ]
            game_results = await asyncio.gather(*game_tasks, return_exceptions=True)
            for game_result in game_results:
                if isinstance(game_result, Exception):
                    await metrics.record_action("game_task", 0.0, False, str(game_result))
        finally:
            duration = time.perf_counter() - gameplay_start_time
            stop_sampling.set()
            await sampler_task

        final_snapshot = query_system_metrics(management_url, ai_url)
        system_metrics = merge_peak_metrics(prometheus_samples, final_snapshot)

    report_data = print_summary_report(
        arguments.games,
        arguments.players_per_game,
        duration,
        metrics,
        system_metrics,
    )

    if arguments.report_json:
        with open(arguments.report_json, "w", encoding="utf-8") as file_handle:
            json.dump(report_data, file_handle, indent=2)
        print(f"Detailed JSON report saved to: {arguments.report_json}")

    return 1 if metrics.total_actions_failed > 0 else 0


def main() -> None:
    exit_code = asyncio.run(main_async())
    sys.exit(exit_code)


if __name__ == "__main__":
    main()
