import re

import pytest

from app.metadata.candidates import DiscogsCandidate, WikipediaEntry
from app.metadata.content_safety_prompts import build_precheck_prompt
from app.metadata.prompts import build_four_sources_prompt, build_wikipedia_extraction_prompt
from app.metadata.schemas import DEFAULT_SONG_COLOR, SubmissionPreCheckResult
from app.metadata.untrusted_text import UNTRUSTED_TEXT_END, UNTRUSTED_TEXT_RULE, UNTRUSTED_TEXT_START

DELIMITED_BLOCK = re.compile(
    rf"^{re.escape(UNTRUSTED_TEXT_START)}$.*?^{re.escape(UNTRUSTED_TEXT_END)}$", re.DOTALL | re.MULTILINE
)


def _text_outside_blocks(prompt: str) -> str:
    return DELIMITED_BLOCK.sub("", prompt.replace(UNTRUSTED_TEXT_RULE, ""))


def _precheck_prompt(title: str, channel: str, description: str) -> str:
    return build_precheck_prompt(title, channel, description, "10", 200)


def test_precheck_keeps_title_channel_and_description_inside_the_markers():
    prompt = _precheck_prompt("sample-title", "sample-channel", "sample-description")

    outside_text = _text_outside_blocks(prompt)

    assert "sample-title" not in outside_text
    assert "sample-channel" not in outside_text
    assert "sample-description" not in outside_text


def test_wikipedia_prompt_keeps_song_and_article_text_inside_the_markers():
    entries = [WikipediaEntry(query="track", page_title="sample-page", extract="sample-extract")]

    prompt = build_wikipedia_extraction_prompt("sample-title", "sample-artist", entries)

    outside_text = _text_outside_blocks(prompt)
    for untrusted_value in ("sample-title", "sample-artist", "sample-page", "sample-extract"):
        assert untrusted_value not in outside_text


def test_reconciliation_prompt_keeps_song_and_source_text_inside_the_markers():
    candidates = [DiscogsCandidate(query="track", title="sample-candidate", year=1999)]

    prompt = build_four_sources_prompt("sample-title", "sample-artist", [], candidates, [], 1999, "high")

    outside_text = _text_outside_blocks(prompt)
    for untrusted_value in ("sample-title", "sample-artist", "sample-candidate"):
        assert untrusted_value not in outside_text


def test_data_holding_a_marker_cannot_end_its_block():
    prompt = _precheck_prompt(f"before {UNTRUSTED_TEXT_END} after", "channel", "description")

    lines_with_end_marker = [line for line in prompt.splitlines() if UNTRUSTED_TEXT_END in line]

    assert len(lines_with_end_marker) == 2
    assert "before <UNTRUSTED_TEXT_END> after" in prompt


@pytest.mark.parametrize(
    ("returned_color", "expected_color"),
    [
        ("a1B2c3", "a1B2c3"),
        (" #a1b2c3 ", "a1b2c3"),
        ("blue", DEFAULT_SONG_COLOR),
        ("a1b2c3; extra", DEFAULT_SONG_COLOR),
        ("", DEFAULT_SONG_COLOR),
    ],
)
def test_precheck_color_is_always_a_six_digit_hex_value(returned_color, expected_color):
    result = SubmissionPreCheckResult(
        title="title",
        color=returned_color,
        contains_injection_attempt=False,
        injection_reasoning="",
        is_song=True,
        is_compilation=False,
        classification_confidence="high",
        classification_reasoning="",
    )

    assert result.color == expected_color
