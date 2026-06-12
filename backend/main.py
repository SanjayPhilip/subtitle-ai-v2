"""Main FastAPI application with async processing"""
import os
import logging
import time
import asyncio
from pathlib import Path
from contextlib import asynccontextmanager
from datetime import datetime
import shutil

from fastapi import FastAPI, UploadFile, File, Form, HTTPException, BackgroundTasks, Query
from fastapi.responses import FileResponse, PlainTextResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from config import get_settings, Settings
from models import JobStatus, LanguageCode, JobResponse, HealthResponse
from jobs import job_store, Job
from services.ffmpeg import FFmpegService, FFmpegError
from services.whisper_engine import WhisperEngine, WhisperEngineError
from services.subtitle_formatter import SubtitleFormatter

# Setup logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Global services
settings = get_settings()
ffmpeg_service = FFmpegService(settings.FFMPEG_PATH, settings.FFPROBE_PATH)
whisper_engine = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize and cleanup resources"""
    global whisper_engine
    logger.info("=" * 50)
    logger.info("Starting SubtitleAI v2...")
    logger.info("=" * 50)

    try:
        whisper_engine = WhisperEngine(settings.MODEL_SIZE, settings.DEVICE)
        logger.info("Whisper engine ready")
    except Exception as e:
        logger.error(f"Failed to initialize Whisper: {e}")
        raise

    settings.UPLOAD_DIR.mkdir(exist_ok=True)

    cleanup_task = asyncio.create_task(_periodic_cleanup())

    yield

    logger.info("Shutting down...")
    cleanup_task.cancel()
    try:
        await cleanup_task
    except asyncio.CancelledError:
        pass

    if settings.UPLOAD_DIR.exists():
        shutil.rmtree(settings.UPLOAD_DIR, ignore_errors=True)


async def _periodic_cleanup():
    """Periodically clean old jobs"""
    while True:
        try:
            await asyncio.sleep(3600)
            await job_store.cleanup_old_jobs(settings.TEMP_FILE_TTL_HOURS)
            logger.info("Periodic cleanup completed")
        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.error(f"Cleanup error: {e}")


app = FastAPI(
    title="SubtitleAI v2",
    description="AI-powered multilingual subtitle generation",
    version="2.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

frontend_path = Path(__file__).parent.parent / "frontend"
if frontend_path.exists():
    app.mount("/static", StaticFiles(directory=str(frontend_path)), name="static")
    logger.info(f"Frontend mounted at /static from {frontend_path}")


@app.get("/", response_class=FileResponse)
async def root():
    """Serve frontend"""
    if frontend_path.exists():
        return str(frontend_path / "index.html")
    return {"message": "SubtitleAI v2 API - Visit /docs for API documentation"}


@app.get("/api/health", response_model=HealthResponse)
async def health():
    """Health check with model info"""
    return HealthResponse(
        status="healthy" if whisper_engine and whisper_engine.is_loaded() else "degraded",
        model=whisper_engine.get_model_info() if whisper_engine else {},
        ffmpeg="available",
        queue_size=job_store.get_queue_size(),
        active_jobs=job_store.get_active_count()
    )


@app.get("/api/languages")
async def get_languages():
    """Get supported languages"""
    languages = {
        "auto": {"name": "Auto Detect", "native": "Auto"},
        "en": {"name": "English", "native": "English"},
        "ml": {"name": "Malayalam", "native": "മലയാളം"},
        "hi": {"name": "Hindi", "native": "हिन्दी"},
        "ta": {"name": "Tamil", "native": "தமிழ்"},
        "te": {"name": "Telugu", "native": "తెలుగు"},
        "kn": {"name": "Kannada", "native": "ಕನ್ನಡ"},
        "bn": {"name": "Bengali", "native": "বাংলা"},
        "gu": {"name": "Gujarati", "native": "ગુજરાતી"},
        "mr": {"name": "Marathi", "native": "मराठी"},
        "pa": {"name": "Punjabi", "native": "ਪੰਜਾਬੀ"},
        "ur": {"name": "Urdu", "native": "اردو"},
        "ar": {"name": "Arabic", "native": "العربية"},
        "fr": {"name": "French", "native": "Français"},
        "de": {"name": "German", "native": "Deutsch"},
        "es": {"name": "Spanish", "native": "Español"},
        "pt": {"name": "Portuguese", "native": "Português"},
        "it": {"name": "Italian", "native": "Italiano"},
        "nl": {"name": "Dutch", "native": "Nederlands"},
        "ru": {"name": "Russian", "native": "Русский"},
        "ja": {"name": "Japanese", "native": "日本語"},
        "ko": {"name": "Korean", "native": "한국어"},
        "zh": {"name": "Chinese", "native": "中文"},
        "pl": {"name": "Polish", "native": "Polski"},
        "tr": {"name": "Turkish", "native": "Türkçe"},
        "vi": {"name": "Vietnamese", "native": "Tiếng Việt"},
        "th": {"name": "Thai", "native": "ไทย"},
        "id": {"name": "Indonesian", "native": "Bahasa Indonesia"},
        "ms": {"name": "Malay", "native": "Bahasa Melayu"},
        "uk": {"name": "Ukrainian", "native": "Українська"},
        "cs": {"name": "Czech", "native": "Čeština"},
        "el": {"name": "Greek", "native": "Ελληνικά"},
        "he": {"name": "Hebrew", "native": "עברית"},
        "fa": {"name": "Persian", "native": "فارسی"},
    }
    return {"languages": languages, "count": len(languages)}


@app.post("/api/jobs", response_model=JobResponse)
async def create_job(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    language: str = Form("auto"),
    translate: bool = Form(False),
    format: str = Form("srt")
):
    """Create a new transcription job"""

    if not file.filename:
        raise HTTPException(400, "No file provided")

    ext = Path(file.filename).suffix.lower()
    if ext not in settings.ALLOWED_EXTENSIONS:
        raise HTTPException(400, f"Unsupported format: {ext}. Supported: {', '.join(settings.ALLOWED_EXTENSIONS)}")

    if format not in ("srt", "vtt", "txt", "json"):
        raise HTTPException(400, "Format must be srt, vtt, txt, or json")

    job = await job_store.create()
    upload_path = settings.UPLOAD_DIR / f"{job.job_id}_input{ext}"

    try:
        logger.info(f"Job {job.job_id}: Receiving upload: {file.filename}")
        await job_store.update(job.job_id, status="uploading", message="Receiving file...")

        with open(upload_path, "wb") as f:
            chunk_size = 1024 * 1024
            total_size = 0
            max_size = settings.MAX_FILE_SIZE_MB * 1024 * 1024

            while chunk := await file.read(chunk_size):
                total_size += len(chunk)
                if total_size > max_size:
                    upload_path.unlink()
                    raise HTTPException(413, f"File exceeds {settings.MAX_FILE_SIZE_MB}MB limit")
                f.write(chunk)

        logger.info(f"Job {job.job_id}: Validating media...")
        media_info = ffmpeg_service.validate_media(upload_path)

        if not media_info["valid"]:
            upload_path.unlink()
            raise HTTPException(400, "No audio stream found in file")

        if media_info["duration"] > settings.MAX_DURATION_MINUTES * 60:
            upload_path.unlink()
            raise HTTPException(400, f"File exceeds {settings.MAX_DURATION_MINUTES} minute limit")

        job.temp_files.append(upload_path)
        await job_store.update(
            job.job_id,
            status="pending",
            message="File uploaded. Ready for processing.",
            progress=5
        )

        background_tasks.add_task(
            process_job,
            job.job_id,
            upload_path,
            language,
            translate,
            format
        )

        return job.to_dict()

    except HTTPException:
        raise
    except Exception as e:
        await job_store.cleanup(job.job_id)
        logger.error(f"Job {job.job_id}: Upload failed: {e}")
        raise HTTPException(500, f"Upload failed: {str(e)}")


@app.get("/api/jobs/{job_id}", response_model=JobResponse)
async def get_job(job_id: str):
    """Get job status and results"""
    job = await job_store.get(job_id)
    if not job:
        raise HTTPException(404, "Job not found")
    return job.to_dict()


@app.get("/api/jobs/{job_id}/download")
async def download_result(
    job_id: str,
    format: str = Query("srt", enum=["srt", "vtt", "txt", "json"])
):
    """Download generated subtitle file"""
    job = await job_store.get(job_id)
    if not job:
        raise HTTPException(404, "Job not found")

    if job.status != "completed":
        raise HTTPException(400, f"Job not ready (status: {job.status})")

    if not job.result or "file_path" not in job.result:
        raise HTTPException(404, "Result file not found")

    file_path = Path(job.result["file_path"])
    if not file_path.exists():
        raise HTTPException(404, "File expired - please reprocess")

    media_types = {
        "srt": "text/plain; charset=utf-8",
        "vtt": "text/vtt; charset=utf-8",
        "txt": "text/plain; charset=utf-8",
        "json": "application/json; charset=utf-8"
    }

    return FileResponse(
        file_path,
        media_type=media_types.get(format, "text/plain"),
        filename=f"subtitles_{job_id}.{format}"
    )


@app.delete("/api/jobs/{job_id}")
async def cancel_job(job_id: str):
    """Cancel and cleanup a job"""
    job = await job_store.get(job_id)
    if not job:
        raise HTTPException(404, "Job not found")

    if job.status in ("completed", "failed"):
        await job_store.cleanup(job_id)
        return {"message": "Job cleaned up"}

    await job_store.update(job_id, status="cancelled", message="Cancelled by user")
    await job_store.cleanup(job_id)
    return {"message": "Job cancelled and cleaned up"}


async def process_job(
    job_id: str,
    input_path: Path,
    language: str,
    translate: bool,
    output_format: str
):
    """Background job processing pipeline"""
    job = await job_store.get(job_id)
    if not job:
        logger.error(f"Job {job_id}: Job not found at start of processing")
        return

    start_time = time.time()
    audio_path = None
    result_path = None

    try:
        await job_store.mark_active(job_id)

        # 1. Extract audio
        logger.info(f"Job {job_id}: Extracting audio...")
        await job_store.update(
            job_id,
            status="extracting",
            progress=10,
            message="Extracting audio from media..."
        )

        audio_path = settings.UPLOAD_DIR / f"{job_id}_audio.wav"

        def on_extract_progress(p):
            mapped = 10 + int(p * 0.15)
            asyncio.create_task(job_store.update(job_id, progress=mapped))

        ffmpeg_service.extract_audio(
            input_path,
            audio_path,
            sample_rate=16000,
            channels=1,
            progress_callback=on_extract_progress
        )
        job.temp_files.append(audio_path)

        # 2. Detect language if auto
        detected_language = language
        if language == "auto":
            logger.info(f"Job {job_id}: Detecting language...")
            await job_store.update(job_id, progress=25, message="Detecting language...")
            detected_language = await whisper_engine.detect_language(audio_path)
            logger.info(f"Job {job_id}: Detected language: {detected_language}")

        # 3. Transcribe
        logger.info(f"Job {job_id}: Transcribing (lang={detected_language}, task={'translate' if translate else 'transcribe'})...")
        await job_store.update(
            job_id,
            status="transcribing",
            progress=30,
            message=f"Transcribing audio ({detected_language})... This may take several minutes on CPU."
        )

        task = "translate" if translate else "transcribe"
        segments = await whisper_engine.transcribe(
            audio_path,
            language=None if detected_language == "auto" else detected_language,
            task=task
        )
        logger.info(f"Job {job_id}: Transcription complete, {len(segments)} segments found")

        await job_store.update(job_id, progress=70, message="Processing segments...")

        # 4. Post-process
        segments = SubtitleFormatter.merge_short_segments(
            segments,
            language=detected_language,
            min_duration=1.0,
            max_chars=80,
            max_duration=7.0
        )

        # 5. Generate output
        logger.info(f"Job {job_id}: Generating {output_format}...")
        await job_store.update(
            job_id,
            status="formatting",
            progress=85,
            message=f"Generating {output_format.upper()} file..."
        )

        result_path = settings.UPLOAD_DIR / f"{job_id}.{output_format}"

        if output_format == "srt":
            content = SubtitleFormatter.to_srt(segments)
        elif output_format == "vtt":
            content = SubtitleFormatter.to_vtt(segments, title="SubtitleAI")
        elif output_format == "txt":
            content = SubtitleFormatter.to_txt(segments, with_timestamps=True)
        else:
            content = SubtitleFormatter.to_json(segments, {
                "language": detected_language,
                "translated": translate,
                "segments_count": len(segments),
            })

        result_path.write_text(content, encoding="utf-8")
        job.temp_files.append(result_path)

        # 6. Complete
        processing_time = time.time() - start_time
        logger.info(f"Job {job_id}: Completed in {processing_time:.1f}s")

        await job_store.update(
            job_id,
            status="completed",
            progress=100,
            message="Done! Subtitles ready for download.",
            result={
                "file_path": str(result_path),
                "segments": segments[:50],
                "total_segments": len(segments),
                "language": detected_language,
                "translated": translate,
                "duration": ffmpeg_service.get_duration(input_path),
            },
            completed_at=datetime.now(),
            processing_time=processing_time
        )

        # Cleanup
        if input_path.exists() and input_path != audio_path:
            input_path.unlink()
            job.temp_files.remove(input_path)
        if audio_path.exists():
            audio_path.unlink()
            job.temp_files.remove(audio_path)

        await job_store.mark_inactive(job_id)

    except FFmpegError as e:
        logger.error(f"Job {job_id}: FFmpeg error: {e}")
        await job_store.update(
            job_id,
            status="failed",
            error=f"Media processing error: {str(e)}"
        )
        await job_store.mark_inactive(job_id)
    except WhisperEngineError as e:
        logger.error(f"Job {job_id}: Whisper error: {e}")
        await job_store.update(
            job_id,
            status="failed",
            error=f"AI transcription error: {str(e)}"
        )
        await job_store.mark_inactive(job_id)
    except Exception as e:
        logger.error(f"Job {job_id}: Unexpected error: {e}", exc_info=True)
        await job_store.update(
            job_id,
            status="failed",
            error=f"Processing failed: {str(e)}"
        )
        await job_store.mark_inactive(job_id)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
