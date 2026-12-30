from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    openai_api_key: str
    youtube_api_key: str
    discogs_consumer_key: str
    discogs_consumer_secret: str
    internal_service_api_key: str
    reconciliation_model: str = "gpt-6-luna"
    embedding_model: str = "text-embedding-3-small"

    deepinfra_api_key: str
    deepinfra_model: str = "deepseek-ai/DeepSeek-V4-Flash"

    # Direct Postgres connection for reading and writing rows; the core service owns the schema.
    database_url: str

    # Per-wiki bot credentials unlock authenticated rate limits; they do not transfer between wikis.
    wikidata_bot_username: str | None = None
    wikidata_bot_password: str | None = None
    wikipedia_bot_username: str | None = None
    wikipedia_bot_password: str | None = None

    sentry_dsn: str | None = None
    sentry_traces_sample_rate: float = 0.1
    sentry_environment: str = "dev"

    # OTLP export stays inactive until an endpoint is set; headers use "Key=Value" format from Settings.
    otel_exporter_otlp_endpoint: str | None = None
    otel_exporter_otlp_headers: str | None = None


settings = Settings()
