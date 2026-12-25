from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND = Path(__file__).parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND / ".env", extra="ignore")
    inference_provider: str = ""
    inference_model: str = ""
    inference_api_key: SecretStr = SecretStr("")
    inference_base_url: str = ""
    embedding_model: str = ""
    embedding_base_url: str = "http://127.0.0.1:11434/v1"
    embedding_api_key: SecretStr = SecretStr("")
    chat_db: str = ""
    # Open-Meteo can be self-hosted.
    weather_url: str = "https://api.open-meteo.com/v1/forecast"
    geocoding_url: str = "https://geocoding-api.open-meteo.com/v1/search"


@lru_cache
def get_settings() -> Settings:
    return Settings()
