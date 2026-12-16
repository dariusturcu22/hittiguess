import httpx
import pytest

from app.metadata.sources import mediawiki, wikidata, wikipedia
from app.metadata.sources.mediawiki import (
    ANONYMOUS_LIMIT_PER_MINUTE,
    AUTHENTICATED_LIMIT_PER_MINUTE,
    RATE_LIMIT_TARGET_UTILIZATION,
    SECONDS_PER_MINUTE,
    MediaWikiClient,
)
from app.metadata.sources.pace_state import STAGE_WIKIDATA

API_URL = "https://wiki.example.test/w/api.php"
CREDENTIALS = ("bot-name", "bot-password")


def _delay_for(limit_per_minute):
    return pytest.approx(SECONDS_PER_MINUTE / (limit_per_minute * RATE_LIMIT_TARGET_UTILIZATION))


def test_both_wikis_use_the_shared_client_with_their_own_address_and_pace():
    assert isinstance(wikidata._wiki, MediaWikiClient)
    assert isinstance(wikipedia._wiki, MediaWikiClient)
    assert (wikidata._wiki.api_url, wikipedia._wiki.api_url) == (wikidata.API_URL, wikipedia.API_URL)
    assert wikidata._wiki._pacer is not wikipedia._wiki._pacer


def test_an_anonymous_client_paces_at_the_anonymous_limit(mocker):
    build = mocker.patch.object(mediawiki, "build_authenticated_client", return_value=None)
    client = MediaWikiClient(API_URL, STAGE_WIKIDATA, lambda: (None, None))

    assert client.delay_seconds() == _delay_for(ANONYMOUS_LIMIT_PER_MINUTE)
    build.assert_called_once_with(API_URL, None, None)


def test_a_signed_in_client_logs_in_once_and_sends_every_request_through_it(mocker):
    signed_in_client = mocker.Mock(spec=httpx.Client)
    build = mocker.patch.object(mediawiki, "build_authenticated_client", return_value=signed_in_client)
    mocker.patch("app.metadata.sources.pacing.time.sleep")
    request = mocker.patch.object(mediawiki, "get_with_backoff")
    request.return_value.json.return_value = {"ok": True}
    client = MediaWikiClient(API_URL, STAGE_WIKIDATA, lambda: CREDENTIALS)

    assert client.get({"action": "query"}) == {"ok": True}
    client.get({"action": "query"})

    build.assert_called_once_with(API_URL, *CREDENTIALS)
    assert [call.kwargs["client"] for call in request.call_args_list] == [signed_in_client, signed_in_client]
    assert client.delay_seconds() == _delay_for(AUTHENTICATED_LIMIT_PER_MINUTE)
