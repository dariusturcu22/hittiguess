import json
import logging
import traceback

import httpx
import pytest
import respx
from httpx import Response
from sentry_sdk.utils import event_from_exception

from app.metadata.sources import youtube
from app.observability.logging_config import JsonLineFormatter, SecretRedactionFilter
from app.observability.sentry import scrub_event
from app.usage.recorder import OPERATION_YOUTUBE_PLAYLIST_ITEMS_LIST, OPERATION_YOUTUBE_VIDEOS_LIST

VIDEO_API_HOST = "https://www.googleapis.com/youtube/v3/videos"
PLAYLIST_ITEMS_API_HOST = "https://www.googleapis.com/youtube/v3/playlistItems"


def _api_response_payload():
    return {
        "items": [
            {
                "snippet": {
                    "channelTitle": "Real Artist",
                    "title": "Real Song",
                    "description": "A song description.",
                    "tags": ["music"],
                    "publishedAt": "2014-05-01T00:00:00Z",
                    "categoryId": "10",
                },
                "contentDetails": {"duration": "PT3M52S"},
            }
        ]
    }


@respx.mock
def test_fetch_youtube_metadata_extracts_category_and_duration():
    respx.get(url__startswith=VIDEO_API_HOST).mock(return_value=Response(200, json=_api_response_payload()))

    data = youtube.fetch_youtube_metadata("https://youtube.com/watch?v=dQw4w9WgXcQ")

    assert data["category_id"] == "10"
    assert data["duration_seconds"] == 232
    assert data["video_title"] == "Real Song"


@respx.mock
def test_fetch_youtube_metadata_missing_content_details_yields_none_duration():
    payload = _api_response_payload()
    del payload["items"][0]["contentDetails"]
    del payload["items"][0]["snippet"]["categoryId"]
    respx.get(url__startswith=VIDEO_API_HOST).mock(return_value=Response(200, json=payload))

    data = youtube.fetch_youtube_metadata("https://youtube.com/watch?v=dQw4w9WgXcQ")

    assert data["category_id"] == "unknown"
    assert data["duration_seconds"] is None


@respx.mock
def test_fetch_youtube_metadata_no_items_returns_unknown_defaults():
    respx.get(url__startswith=VIDEO_API_HOST).mock(return_value=Response(200, json={"items": []}))

    data = youtube.fetch_youtube_metadata("https://youtube.com/watch?v=dQw4w9WgXcQ")

    assert data == youtube.UNKNOWN_DEFAULTS
    assert data["category_id"] == "unknown"
    assert data["duration_seconds"] is None


def _playlist_page_payload(video_ids: list[str], next_page_token: str | None = None) -> dict:
    payload = {"items": [{"contentDetails": {"videoId": video_id}} for video_id in video_ids]}
    if next_page_token:
        payload["nextPageToken"] = next_page_token
    return payload


@respx.mock
def test_fetch_playlist_video_ids_paginates_across_multiple_pages():
    pages_by_token = {
        None: _playlist_page_payload(["video-one", "video-two"], "page-two-token"),
        "page-two-token": _playlist_page_payload(["video-three", "video-four"]),
    }

    def respond_for_page(request: httpx.Request) -> Response:
        page_token = request.url.params.get("pageToken")
        return Response(200, json=pages_by_token[page_token])

    respx.get(url__startswith=PLAYLIST_ITEMS_API_HOST).mock(side_effect=respond_for_page)

    video_ids = youtube.fetch_playlist_video_ids("PL123")

    assert video_ids == ["video-one", "video-two", "video-three", "video-four"]


@respx.mock
def test_fetch_playlist_video_ids_with_zero_items_returns_an_empty_list():
    respx.get(url__startswith=PLAYLIST_ITEMS_API_HOST).mock(return_value=Response(200, json={"items": []}))

    assert youtube.fetch_playlist_video_ids("PL123") == []


@respx.mock
def test_fetch_playlist_video_ids_raises_when_the_first_page_fails():
    respx.get(url__startswith=PLAYLIST_ITEMS_API_HOST).mock(return_value=Response(404, json={"error": "not found"}))

    with pytest.raises(youtube.PlaylistFetchError):
        youtube.fetch_playlist_video_ids("does-not-exist")


@respx.mock
def test_fetch_playlist_video_ids_stops_and_returns_partial_results_when_a_later_page_fails():
    call_count = {"total": 0}

    def respond_first_page_then_fail(request: httpx.Request) -> Response:
        call_count["total"] += 1
        if call_count["total"] == 1:
            return Response(200, json=_playlist_page_payload(["video-one"], "page-two-token"))
        raise httpx.ConnectError("connection reset")

    respx.get(url__startswith=PLAYLIST_ITEMS_API_HOST).mock(side_effect=respond_first_page_then_fail)

    video_ids = youtube.fetch_playlist_video_ids("PL123")

    assert video_ids == ["video-one"]
    assert call_count["total"] == 2


def _videos_batch_payload(video_infos: list[tuple[str, str, str]]) -> dict:
    return {
        "items": [
            {"id": video_id, "snippet": {"title": title, "channelTitle": channel_title}}
            for video_id, title, channel_title in video_infos
        ]
    }


@respx.mock
def test_fetch_video_titles_and_channels_maps_each_id_to_its_title_and_channel():
    respx.get(url__startswith=VIDEO_API_HOST).mock(
        return_value=Response(
            200,
            json=_videos_batch_payload(
                [("video-one", "Real Song", "Real Channel"), ("video-two", "Another Song", "Another Channel")]
            ),
        )
    )

    video_info = youtube.fetch_video_titles_and_channels(["video-one", "video-two"])

    assert video_info == {
        "video-one": {"title": "Real Song", "channel_title": "Real Channel"},
        "video-two": {"title": "Another Song", "channel_title": "Another Channel"},
    }


@respx.mock
def test_fetch_video_titles_and_channels_batches_past_fifty_ids():
    video_ids = [f"video-{index}" for index in range(60)]
    call_count = {"total": 0}

    def respond_for_batch(request: httpx.Request) -> Response:
        call_count["total"] += 1
        requested_ids = request.url.params.get("id").split(",")
        return Response(200, json=_videos_batch_payload([(video_id, "Title", "Channel") for video_id in requested_ids]))

    respx.get(url__startswith=VIDEO_API_HOST).mock(side_effect=respond_for_batch)

    video_info = youtube.fetch_video_titles_and_channels(video_ids)

    assert call_count["total"] == 2
    assert len(video_info) == 60


@respx.mock
def test_fetch_video_titles_and_channels_skips_a_failed_batch_without_raising():
    respx.get(url__startswith=VIDEO_API_HOST).mock(return_value=Response(500, json={"error": "server error"}))

    video_info = youtube.fetch_video_titles_and_channels(["video-one"])

    assert video_info == {}


SUCCESS_STATUS = 200
QUOTA_EXCEEDED_STATUS = 403


@respx.mock
@pytest.mark.parametrize("status_code", [SUCCESS_STATUS, QUOTA_EXCEEDED_STATUS])
def test_every_answered_youtube_request_records_its_quota(mocker, status_code):
    record_mock = mocker.patch("app.metadata.sources.youtube.usage_recorder.record_youtube_request")
    respx.get(url__startswith=VIDEO_API_HOST).mock(return_value=Response(status_code, json={"items": []}))
    respx.get(url__startswith=PLAYLIST_ITEMS_API_HOST).mock(return_value=Response(status_code, json={"items": []}))

    youtube.fetch_youtube_metadata("https://youtube.com/watch?v=dQw4w9WgXcQ")
    youtube.fetch_video_titles_and_channels(["dQw4w9WgXcQ"])
    try:
        youtube.fetch_playlist_video_ids("PLsample")
    except youtube.PlaylistFetchError:
        pass

    recorded_operations = [recorded_call.args[0] for recorded_call in record_mock.call_args_list]
    assert recorded_operations == [
        OPERATION_YOUTUBE_VIDEOS_LIST, OPERATION_YOUTUBE_VIDEOS_LIST, OPERATION_YOUTUBE_PLAYLIST_ITEMS_LIST
    ]


@respx.mock
def test_a_youtube_request_without_a_response_records_nothing(mocker):
    record_mock = mocker.patch("app.metadata.sources.youtube.usage_recorder.record_youtube_request")
    respx.get(url__startswith=VIDEO_API_HOST).mock(side_effect=httpx.ConnectTimeout("timed out"))

    youtube.fetch_youtube_metadata("https://youtube.com/watch?v=dQw4w9WgXcQ")

    record_mock.assert_not_called()


FAKE_API_KEY = "fake-key-value-for-tests"
CREDENTIAL_HEADER = "X-Goog-Api-Key"
FORBIDDEN_STATUS = 403


@pytest.fixture
def fake_youtube_api_key(monkeypatch):
    monkeypatch.setattr(youtube.settings, "youtube_api_key", FAKE_API_KEY)


def _assert_credential_only_in_header(request: httpx.Request) -> None:
    assert request.headers[CREDENTIAL_HEADER] == FAKE_API_KEY
    assert FAKE_API_KEY not in str(request.url)


@respx.mock
def test_every_youtube_request_sends_the_credential_in_a_header_not_the_url(fake_youtube_api_key):
    video_route = respx.get(url__startswith=VIDEO_API_HOST).mock(return_value=Response(200, json=_api_response_payload()))
    playlist_route = respx.get(url__startswith=PLAYLIST_ITEMS_API_HOST).mock(return_value=Response(200, json={"items": []}))

    youtube.fetch_youtube_metadata("https://youtube.com/watch?v=dQw4w9WgXcQ")
    youtube.fetch_video_titles_and_channels(["dQw4w9WgXcQ"])
    youtube.fetch_video_durations(["dQw4w9WgXcQ"])
    youtube.fetch_playlist_video_ids("PLsample")

    sent_requests = [call.request for call in [*video_route.calls, *playlist_route.calls]]
    assert len(sent_requests) == 4
    for sent_request in sent_requests:
        _assert_credential_only_in_header(sent_request)


@respx.mock
def test_a_quota_failure_leaks_the_credential_into_no_exception_text_log_record_or_error_event(
    fake_youtube_api_key, mocker, caplog
):
    respx.get(url__startswith=VIDEO_API_HOST).mock(return_value=Response(FORBIDDEN_STATUS, json={"error": "quota"}))
    captured_errors: list[BaseException] = []
    mocker.patch("app.observability.error_reporting.sentry_sdk.capture_exception", side_effect=captured_errors.append)

    with caplog.at_level(logging.ERROR):
        youtube.fetch_youtube_metadata("https://youtube.com/watch?v=dQw4w9WgXcQ")

    (captured_error,) = captured_errors
    formatted_exception = "".join(
        traceback.format_exception(type(captured_error), captured_error, captured_error.__traceback__)
    )
    assert FAKE_API_KEY not in formatted_exception
    (error_record,) = [record for record in caplog.records if record.exc_info]
    assert FAKE_API_KEY not in JsonLineFormatter().format(error_record)
    redacted_record = SecretRedactionFilter().filter(error_record)
    assert FAKE_API_KEY not in repr(vars(redacted_record))
    sentry_event, _hint = event_from_exception(error_record.exc_info)
    assert FAKE_API_KEY not in json.dumps(scrub_event(sentry_event, {}))
    assert FAKE_API_KEY not in caplog.text
