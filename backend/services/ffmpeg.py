"""Robust FFmpeg wrapper with validation and cleanup"""
import subprocess
import json
from pathlib import Path
from typing import Optional, Callable
import logging
import asyncio

logger = logging.getLogger(__name__)


class FFmpegError(Exception):
    pass


class FFmpegService:
    def __init__(self, ffmpeg_path: str = "ffmpeg", ffprobe_path: str = "ffprobe"):
        self.ffmpeg = ffmpeg_path
        self.ffprobe = ffprobe_path
        self._validate_install()

    def _validate_install(self):
        """Check FFmpeg is installed and accessible"""
        try:
            result = subprocess.run(
                [self.ffmpeg, "-version"],
                capture_output=True,
                text=True,
                check=True,
                timeout=5
            )
            version = result.stdout.split('\n')[0]
            logger.info(f"FFmpeg found: {version}")
        except (subprocess.CalledProcessError, FileNotFoundError, subprocess.TimeoutExpired):
            raise FFmpegError(
                f"FFmpeg not found at '{self.ffmpeg}'. "
                "Install FFmpeg and add to PATH: https://ffmpeg.org/download.html"
            )

        try:
            subprocess.run(
                [self.ffprobe, "-version"],
                capture_output=True,
                check=True,
                timeout=5
            )
        except (subprocess.CalledProcessError, FileNotFoundError, subprocess.TimeoutExpired):
            raise FFmpegError(
                f"FFprobe not found at '{self.ffprobe}'. "
                "Install FFmpeg and add to PATH."
            )

    def get_media_info(self, file_path: Path) -> dict:
        """Probe media file for duration, streams, etc."""
        cmd = [
            self.ffprobe,
            "-v", "quiet",
            "-print_format", "json",
            "-show_format",
            "-show_streams",
            str(file_path)
        ]
        try:
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                check=True,
                timeout=30
            )
            return json.loads(result.stdout)
        except subprocess.TimeoutExpired:
            raise FFmpegError("FFprobe timed out analyzing file")
        except json.JSONDecodeError:
            raise FFmpegError("Invalid FFprobe output")

    def get_duration(self, file_path: Path) -> float:
        """Get media duration in seconds"""
        info = self.get_media_info(file_path)
        duration = info.get("format", {}).get("duration")
        if duration:
            return float(duration)

        streams = info.get("streams", [])
        for stream in streams:
            if stream.get("duration"):
                return float(stream["duration"])

        return 0.0

    def extract_audio(
        self,
        input_path: Path,
        output_path: Path,
        sample_rate: int = 16000,
        channels: int = 1,
        progress_callback: Optional[Callable[[int], None]] = None
    ) -> Path:
        """
        Extract audio optimized for Whisper.
        Returns path to extracted WAV file.
        """
        if not input_path.exists():
            raise FFmpegError(f"Input file not found: {input_path}")

        info = self.get_media_info(input_path)
        streams = info.get("streams", [])
        audio_streams = [s for s in streams if s.get("codec_type") == "audio"]

        if not audio_streams:
            raise FFmpegError("No audio stream found in file")

        duration = self.get_duration(input_path)

        cmd = [
            self.ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel", "error",
            "-i", str(input_path),
            "-vn",
            "-ar", str(sample_rate),
            "-ac", str(channels),
            "-f", "wav",
            "-acodec", "pcm_s16le",
        ]

        if progress_callback and duration > 0:
            cmd.extend([
                "-progress", "pipe:1",
                "-nostats"
            ])

        cmd.append(str(output_path))

        try:
            process = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE if progress_callback else subprocess.DEVNULL,
                stderr=subprocess.PIPE,
                text=True
            )

            if progress_callback and duration > 0:
                for line in process.stdout:
                    if line.startswith("out_time_ms="):
                        try:
                            time_ms = int(line.split("=")[1].strip())
                            progress = min(100, int((time_ms / (duration * 1_000_000)) * 100))
                            progress_callback(progress)
                        except (ValueError, IndexError):
                            pass

            stdout, stderr = process.communicate(timeout=3600)

            if process.returncode != 0:
                error_msg = stderr[-500:] if stderr else "Unknown error"
                raise FFmpegError(f"FFmpeg failed (code {process.returncode}): {error_msg}")

            if not output_path.exists() or output_path.stat().st_size == 0:
                raise FFmpegError("FFmpeg produced empty output file")

            return output_path

        except subprocess.TimeoutExpired:
            process.kill()
            raise FFmpegError("FFmpeg extraction timed out (1 hour)")
        except Exception as e:
            if output_path.exists():
                try:
                    output_path.unlink()
                except Exception:
                    pass
            raise FFmpegError(f"Audio extraction failed: {str(e)}")

    def validate_media(self, file_path: Path) -> dict:
        """Validate media file and return metadata"""
        info = self.get_media_info(file_path)
        streams = info.get("streams", [])

        audio_streams = [s for s in streams if s.get("codec_type") == "audio"]
        video_streams = [s for s in streams if s.get("codec_type") == "video"]

        duration = self.get_duration(file_path)

        audio_info = audio_streams[0] if audio_streams else {}
        sample_rate = audio_info.get("sample_rate")
        channels = audio_info.get("channels")

        warnings = []
        if duration > 7200:
            warnings.append("Long file - processing may take significant time")
        if sample_rate and int(sample_rate) < 16000:
            warnings.append("Low sample rate - may affect accuracy")

        return {
            "valid": len(audio_streams) > 0,
            "duration": duration,
            "has_video": len(video_streams) > 0,
            "audio_streams": len(audio_streams),
            "sample_rate": sample_rate,
            "channels": channels,
            "warnings": warnings,
        }
