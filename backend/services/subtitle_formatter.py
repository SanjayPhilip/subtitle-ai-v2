"""SRT/VTT/TXT generation with proper formatting and language-aware segmentation"""
import re
from typing import List, Dict, Any
from datetime import timedelta


class SubtitleFormatter:
    SENTENCE_ENDERS = {
        'default': re.compile(r'[.!?।\u0964\u0965]$'),
        'ml': re.compile(r'[.!?।\u0D4D\u0D46\u0D47\u0D48]$'),
        'hi': re.compile(r'[.!?।\u0964\u0965]$'),
        'ta': re.compile(r'[.!?।\u0BE7-\u0BEF]$'),
        'te': re.compile(r'[.!?।]$'),
        'kn': re.compile(r'[.!?।]$'),
        'ja': re.compile(r'[。！？．]$'),
        'zh': re.compile(r'[。！？．]$'),
    }

    @staticmethod
    def format_time_srt(seconds: float) -> str:
        """Convert seconds to SRT format: HH:MM:SS,mmm"""
        td = timedelta(seconds=max(0, seconds))
        total_seconds = int(td.total_seconds())
        hrs = total_seconds // 3600
        mins = (total_seconds % 3600) // 60
        secs = total_seconds % 60
        ms = int((max(0, seconds) % 1) * 1000)
        return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"

    @staticmethod
    def format_time_vtt(seconds: float) -> str:
        """Convert seconds to VTT format: HH:MM:SS.mmm"""
        td = timedelta(seconds=max(0, seconds))
        total_seconds = int(td.total_seconds())
        hrs = total_seconds // 3600
        mins = (total_seconds % 3600) // 60
        secs = total_seconds % 60
        ms = int((max(0, seconds) % 1) * 1000)
        return f"{hrs:02d}:{mins:02d}:{secs:02d}.{ms:03d}"

    @classmethod
    def get_sentence_ender(cls, language: str) -> re.Pattern:
        """Get sentence end regex for language"""
        return cls.SENTENCE_ENDERS.get(language, cls.SENTENCE_ENDERS['default'])

    @classmethod
    def merge_short_segments(
        cls,
        segments: List[Dict[str, Any]],
        language: str = "en",
        min_duration: float = 1.0,
        max_chars: int = 80,
        max_duration: float = 7.0
    ) -> List[Dict[str, Any]]:
        """Merge segments that are too short or break mid-sentence."""
        if not segments:
            return []

        ender = cls.get_sentence_ender(language)
        merged = []
        current = {
            "id": 1,
            "start": segments[0]["start"],
            "end": segments[0]["end"],
            "text": segments[0]["text"],
            "confidence": segments[0].get("confidence", 0),
        }

        for seg in segments[1:]:
            text = seg["text"].strip()
            duration = seg["end"] - seg["start"]
            current_duration = current["end"] - current["start"]
            current_text = current["text"].strip()

            is_complete = bool(ender.search(current_text))

            should_merge = (
                duration < min_duration or
                (not is_complete and current_duration < 3.0) or
                (len(current_text) + len(text) < max_chars and current_duration < max_duration and not is_complete)
            )

            if should_merge:
                current["end"] = seg["end"]
                current["text"] = (current["text"] + " " + text).strip()
                if "confidence" in seg and current.get("confidence"):
                    current["confidence"] = (current["confidence"] + seg["confidence"]) / 2
                elif "confidence" in seg:
                    current["confidence"] = seg["confidence"]
            else:
                merged.append(dict(current))
                current = {
                    "id": len(merged) + 1,
                    "start": seg["start"],
                    "end": seg["end"],
                    "text": text,
                    "confidence": seg.get("confidence", 0),
                }

        merged.append(dict(current))
        return cls._split_long_segments(merged, max_chars, max_duration)

    @classmethod
    def _split_long_segments(
        cls,
        segments: List[Dict[str, Any]],
        max_chars: int,
        max_duration: float
    ) -> List[Dict[str, Any]]:
        """Split segments that are too long"""
        result = []

        for seg in segments:
            duration = seg["end"] - seg["start"]
            text = seg["text"]

            if len(text) <= max_chars and duration <= max_duration:
                result.append(seg)
                continue

            words = text.split()
            if len(words) <= 1:
                result.append(seg)
                continue

            mid = len(words) // 2
            first_text = " ".join(words[:mid])
            second_text = " ".join(words[mid:])

            mid_time = seg["start"] + (duration / 2)

            result.append({
                "id": len(result) + 1,
                "start": seg["start"],
                "end": mid_time,
                "text": first_text,
                "confidence": seg.get("confidence", 0),
            })
            result.append({
                "id": len(result) + 1,
                "start": mid_time,
                "end": seg["end"],
                "text": second_text,
                "confidence": seg.get("confidence", 0),
            })

        for i, seg in enumerate(result, 1):
            seg["id"] = i

        return result

    @classmethod
    def to_srt(cls, segments: List[Dict[str, Any]]) -> str:
        """Generate SRT format"""
        lines = []
        for seg in segments:
            start = cls.format_time_srt(seg["start"])
            end = cls.format_time_srt(seg["end"])
            text = seg["text"].replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            lines.extend([
                f"{seg['id']}",
                f"{start} --> {end}",
                f"{text}",
                ""
            ])
        return "\n".join(lines)

    @classmethod
    def to_vtt(cls, segments: List[Dict[str, Any]], title: str = "SubtitleAI") -> str:
        """Generate WebVTT format"""
        lines = [
            "WEBVTT",
            f"Title: {title}",
            "Kind: captions",
            "Language: auto",
            ""
        ]

        for seg in segments:
            start = cls.format_time_vtt(seg["start"])
            end = cls.format_time_vtt(seg["end"])
            lines.extend([
                f"{start} --> {end}",
                seg["text"],
                ""
            ])

        return "\n".join(lines)

    @classmethod
    def to_txt(cls, segments: List[Dict[str, Any]], with_timestamps: bool = False) -> str:
        """Generate plain text"""
        if with_timestamps:
            lines = []
            for seg in segments:
                start = cls.format_time_srt(seg["start"])[:8]
                lines.append(f"[{start}] {seg['text']}")
            return "\n".join(lines)
        return " ".join(seg["text"] for seg in segments)

    @classmethod
    def to_json(cls, segments: List[Dict[str, Any]], metadata: Dict = None) -> str:
        """Generate JSON with metadata"""
        import json
        data = {
            "version": "1.0",
            "segments": segments,
        }
        if metadata:
            data["metadata"] = metadata
        return json.dumps(data, indent=2, ensure_ascii=False)
