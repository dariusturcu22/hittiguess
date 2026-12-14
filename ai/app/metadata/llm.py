from typing import TypeVar

from openai import APIStatusError
from pydantic import BaseModel

from app.clients.deepinfra_client import client as deepinfra_client
from app.clients.openai_client import client
from app.config import settings
from app.observability.error_reporting import report_openai_failure
from app.usage import recorder as usage_recorder
from app.usage.recorder import PROVIDER_DEEPINFRA, PROVIDER_OPENAI

# Keep extraction deterministic across repeated runs.
STRUCTURED_OUTPUT_TEMPERATURE = 0.0
RESPONSE_FORMAT_NOT_SUPPORTED_MESSAGE = "response format is not supported"
EXTRACTION_TOOL_NAME = "extract_structured_result"

ResponseModel = TypeVar("ResponseModel", bound=BaseModel)


def synthesize_with_model(prompt: str, model: str, response_model: type[ResponseModel]) -> ResponseModel:
    """Run a structured-output call against OpenAI without an explicit temperature.

    The reconciliation model rejects any temperature other than its default of 1.
    """
    try:
        completion = client.chat.completions.parse(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            response_format=response_model,
        )
    except Exception as openai_error:
        report_openai_failure(openai_error)
        raise
    usage_recorder.record_chat_completion(PROVIDER_OPENAI, completion)

    parsed = completion.choices[0].message.parsed
    if parsed is None:
        raise ValueError(f"{model} response did not match the expected schema")

    return parsed


def _extract_via_tool_call(prompt: str, response_model: type[ResponseModel]) -> ResponseModel:
    """Fall back to forced tool-calling when the model rejects json_schema response_format."""
    tool = {
        "type": "function",
        "function": {
            "name": EXTRACTION_TOOL_NAME,
            "description": "Record the extracted structured result.",
            "parameters": response_model.model_json_schema(),
        },
    }
    completion = deepinfra_client.chat.completions.create(
        model=settings.deepinfra_model,
        temperature=STRUCTURED_OUTPUT_TEMPERATURE,
        messages=[{"role": "user", "content": prompt}],
        tools=[tool],
        tool_choice={"type": "function", "function": {"name": EXTRACTION_TOOL_NAME}},
    )
    usage_recorder.record_chat_completion(PROVIDER_DEEPINFRA, completion)
    tool_calls = completion.choices[0].message.tool_calls
    if not tool_calls:
        raise ValueError(f"{settings.deepinfra_model} did not call {EXTRACTION_TOOL_NAME} via forced tool use")
    return response_model.model_validate_json(tool_calls[0].function.arguments)


def extract_structured(prompt: str, response_model: type[ResponseModel]) -> ResponseModel:
    """Run a structured-output extraction call, falling back to forced tool-calling when needed."""
    try:
        completion = deepinfra_client.chat.completions.parse(
            model=settings.deepinfra_model,
            temperature=STRUCTURED_OUTPUT_TEMPERATURE,
            messages=[{"role": "user", "content": prompt}],
            response_format=response_model,
        )
    except APIStatusError as api_status_error:
        response_body = api_status_error.body
        error_message = str(response_body.get("message", "")) if response_body else ""
        if RESPONSE_FORMAT_NOT_SUPPORTED_MESSAGE in error_message:
            return _extract_via_tool_call(prompt, response_model)
        raise
    usage_recorder.record_chat_completion(PROVIDER_DEEPINFRA, completion)

    parsed = completion.choices[0].message.parsed
    if parsed is None:
        raise ValueError(f"{settings.deepinfra_model} response did not match the expected schema")
    return parsed
