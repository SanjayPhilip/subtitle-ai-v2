"""Pydantic models for request/response validation"""
from pydantic import BaseModel, Field
from typing import Optional, List
from enum import Enum
from datetime import datetime


class JobStatus(str, Enum):
    PENDING = "pending"
    UPLOADING = "uploading"
    EXTRACTING = "extracting"
    TRANSCRIBING = "transcribing"
    FORMATTING = "formatting"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class LanguageCode(str, Enum):
    AUTO = "auto"
    EN = "en"
    ML = "ml"  # Malayalam
    HI = "hi"  # Hindi
    TA = "ta"  # Tamil
    TE = "te"  # Telugu
    KN = "kn"  # Kannada
    BN = "bn"  # Bengali
    GU = "gu"  # Gujarati
    MR = "mr"  # Marathi
    PA = "pa"  # Punjabi
    UR = "ur"  # Urdu
    AR = "ar"
    FR = "fr"
    DE = "de"
    ES = "es"
    PT = "pt"
    IT = "it"
    NL = "nl"
    RU = "ru"
    JA = "ja"
    KO = "ko"
    ZH = "zh"
    PL = "pl"
    TR = "tr"
    VI = "vi"
    TH = "th"
    ID = "id"
    MS = "ms"
    UK = "uk"
    CS = "cs"
    EL = "el"
    HE = "he"
    FA = "fa"


class Segment(BaseModel):
    id: int
    start: float = Field(..., ge=0)
    end: float = Field(..., ge=0)
    text: str
    confidence: Optional[float] = Field(None, ge=0, le=1)


class TranscriptionRequest(BaseModel):
    language: LanguageCode = LanguageCode.AUTO
    translate: bool = False
    format: str = "srt"  # srt, vtt, txt


class JobResponse(BaseModel):
    job_id: str
    status: JobStatus
    progress: int = Field(0, ge=0, le=100)
    message: Optional[str] = None
    result: Optional[dict] = None
    error: Optional[str] = None
    created_at: datetime
    completed_at: Optional[datetime] = None
    processing_time_seconds: Optional[float] = None


class HealthResponse(BaseModel):
    status: str
    model: dict
    ffmpeg: str
    queue_size: int
    active_jobs: int
