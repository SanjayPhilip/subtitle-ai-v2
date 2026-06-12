"""Centralized configuration with validation"""
import os
from pathlib import Path
from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    # Paths
    UPLOAD_DIR: Path = Path("./temp_uploads")
    MODEL_SIZE: str = "large-v3"
    DEVICE: str = "auto"  # cpu, cuda, auto

    # Limits
    MAX_FILE_SIZE_MB: int = 500
    MAX_DURATION_MINUTES: int = 120
    ALLOWED_EXTENSIONS: set = {'.mp4', '.mkv', '.avi', '.mov', '.webm', '.mp3', '.wav', '.m4a', '.flac', '.ogg'}

    # FFmpeg
    FFMPEG_PATH: str = "ffmpeg"
    FFPROBE_PATH: str = "ffprobe"

    # CORS
    FRONTEND_URL: str = "http://localhost:8000"

    # Cleanup
    TEMP_FILE_TTL_HOURS: int = 24

    class Config:
        env_file = ".env"


@lru_cache()
def get_settings() -> Settings:
    return Settings()


# Ensure upload dir exists
settings = get_settings()
settings.UPLOAD_DIR.mkdir(exist_ok=True)
