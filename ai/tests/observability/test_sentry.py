import json
import sys

from sentry_sdk.data_collection import _resolve
from sentry_sdk.utils import event_from_exception

from app.config import Settings
from app.observability import sentry


def test_init_sentry_is_a_no_op_when_no_dsn_is_configured(mocker):
    mocker.patch.object(sentry.settings, "sentry_dsn", None)
    init_mock = mocker.patch.object(sentry.sentry_sdk, "init")

    sentry.init_sentry()

    init_mock.assert_not_called()


def test_init_sentry_initializes_the_sdk_when_a_dsn_is_configured(mocker):
    mocker.patch.object(sentry.settings, "sentry_dsn", "https://example@o0.ingest.sentry.io/0")
    mocker.patch.object(sentry.settings, "sentry_traces_sample_rate", 0.5)
    mocker.patch.object(sentry.settings, "sentry_environment", "production")
    init_mock = mocker.patch.object(sentry.sentry_sdk, "init")

    sentry.init_sentry()

    init_mock.assert_called_once()
    call_kwargs = init_mock.call_args.kwargs
    assert call_kwargs["dsn"] == "https://example@o0.ingest.sentry.io/0"
    assert call_kwargs["traces_sample_rate"] == 0.5
    assert call_kwargs["environment"] == "production"


def test_errors_of_a_local_run_are_not_labelled_as_production():
    assert Settings.model_fields["sentry_environment"].default == "dev"


FAKE_API_KEY = "fake-key-value-for-tests"
CREDENTIAL_URL = f"https://api.example.test/v1/items?part=snippet&key={FAKE_API_KEY}"


def _event_for_failure_carrying_a_credential_url() -> dict:
    try:
        raise RuntimeError(f"Client error for url {CREDENTIAL_URL}")
    except RuntimeError:
        event, _hint = event_from_exception(sys.exc_info())
    event["breadcrumbs"] = {"values": [{"category": "httplib", "data": {"url": CREDENTIAL_URL}}]}
    event["request"] = {"url": CREDENTIAL_URL, "query_string": f"key={FAKE_API_KEY}&part=snippet"}
    return event


def test_scrub_event_masks_credentials_in_exception_text_and_breadcrumbs_and_request_data():
    event = _event_for_failure_carrying_a_credential_url()
    assert FAKE_API_KEY in json.dumps(event)

    scrubbed_event = sentry.scrub_event(event, {})

    assert FAKE_API_KEY not in json.dumps(scrubbed_event)
    assert "RuntimeError" in json.dumps(scrubbed_event)


def test_scrub_event_masks_credentials_in_stack_frame_variables():
    def fail_with_a_credential_url_in_scope():
        request_url = CREDENTIAL_URL
        raise RuntimeError(request_url)

    try:
        fail_with_a_credential_url_in_scope()
    except RuntimeError:
        event, _hint = event_from_exception(sys.exc_info())

    scrubbed_event = sentry.scrub_event(event, {})

    assert FAKE_API_KEY not in json.dumps(scrubbed_event)


def test_init_sentry_scrubs_errors_and_spans_and_collects_no_private_data(mocker):
    mocker.patch.object(sentry.settings, "sentry_dsn", "https://example@o0.ingest.sentry.io/0")
    init_mock = mocker.patch.object(sentry.sentry_sdk, "init")

    sentry.init_sentry()

    call_kwargs = init_mock.call_args.kwargs
    assert call_kwargs["before_send"] is sentry.scrub_event
    assert call_kwargs["before_send_span"] is sentry.scrub_span
    assert call_kwargs["data_collection"] is sentry.PRIVATE_DATA_COLLECTION


def test_private_data_collection_turns_off_every_default_of_the_sdk():
    resolved = _resolve(sentry.PRIVATE_DATA_COLLECTION)
    allowed_value = resolved.pop("frame_context_lines")

    assert allowed_value > 0
    assert set(resolved) == set(sentry.PRIVATE_DATA_COLLECTION)
    assert "True" not in repr(resolved)
    assert "denylist" not in repr(resolved)


def test_scrub_span_masks_credentials_in_the_name_and_attributes():
    span = {"name": f"GET {CREDENTIAL_URL}", "attributes": {"url.full": CREDENTIAL_URL}}

    assert FAKE_API_KEY not in json.dumps(sentry.scrub_span(span, {}))
