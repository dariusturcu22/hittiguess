from openai import OpenAI

from app.config import settings

DEEPINFRA_BASE_URL = "https://api.deepinfra.com/v1/openai"

# Set an explicit timeout because the SDK defaults to no timeout on hung provider calls.
REQUEST_TIMEOUT_SECONDS = 90.0

client = OpenAI(api_key=settings.deepinfra_api_key, base_url=DEEPINFRA_BASE_URL, timeout=REQUEST_TIMEOUT_SECONDS)
