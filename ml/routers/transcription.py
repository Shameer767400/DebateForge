"""
Transcription router — Speech-to-text endpoints for DebateForge.

Provides Whisper AI and Gemini-based audio transcription with:
  - Automatic language detection for 30+ languages
  - Filler word removal (um, uh, like, you know)
  - Debate-context-aware transcription prompting
  - Dual-mode operation: local Whisper or Gemini API

Endpoints:
  POST /transcription/transcribe — Transcribe audio file to text
  POST /transcription/detect-language — Detect spoken language from audio
  GET  /transcription/status — Transcription service health check
"""

from typing import Tuple
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from services.whisper_service import transcribe_audio
import os
import logging

router = APIRouter(tags=["transcription"])

# Transcription mode
STT_MODE = "local-whisper" if os.getenv("USE_LOCAL_STT", "false").lower() == "true" else "gemini-api"
MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_AUDIO_MIMES = {
    "audio/webm",
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/mpeg",
    "audio/mp3",
    "audio/mp4",
    "audio/x-m4a",
    "audio/m4a",
    "audio/ogg",
    "audio/aac",
}


def _has_valid_audio_magic(buf: bytes) -> bool:
    if len(buf) < 12:
        return False
    # WebM / EBML
    if buf.startswith(b"\x1a\x45\xdf\xa3"):
        return True
    # WAV: RIFF....WAVE
    if buf[:4] == b"RIFF" and buf[8:12] == b"WAVE":
        return True
    # OGG
    if buf.startswith(b"OggS"):
        return True
    # MP3 ID3 or frame sync
    if buf.startswith(b"ID3") or buf[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
        return True
    # AAC ADTS
    if buf[:2] in (b"\xff\xf1", b"\xff\xf9"):
        return True
    # MP4 / M4A container
    if buf[4:8] == b"ftyp":
        return True
    return False


async def _read_validated_audio(file: UploadFile) -> Tuple[bytes, str]:
    raw_content_type = (file.content_type or "audio/webm").split(";")[0].strip().lower()
    if raw_content_type not in ALLOWED_AUDIO_MIMES:
        raise HTTPException(status_code=400, detail="Unsupported audio content type")

    audio_bytes = await file.read(MAX_AUDIO_BYTES + 1)
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file exceeds 10 MB limit")
    if len(audio_bytes) < 500:
        raise HTTPException(status_code=400, detail="Audio file too short or empty")
    if not _has_valid_audio_magic(audio_bytes):
        raise HTTPException(status_code=400, detail="Invalid or unsupported audio file format")
    return audio_bytes, raw_content_type


@router.post("/transcribe")
async def transcribe(
    file: UploadFile = File(..., description="Audio file (webm, wav, mp3, m4a)"),
    topic: str = Form("", max_length=300, description="Debate topic for context-aware transcription"),
):
    """
    Transcribe a spoken debate argument to text.

    Accepts audio in webm, wav, mp3, or m4a format.
    Returns transcribed text with detected language and timing metadata.

    Uses local Whisper model (when USE_LOCAL_STT=true) or
    Google Gemini API (default) for transcription.
    """
    audio_bytes, content_type = await _read_validated_audio(file)
    result = await transcribe_audio(audio_bytes, topic[:300], content_type)

    if not result.get("success"):
        logging.warning(f"[TRANSCRIPTION] Failed: {result.get('error', 'unknown')}")
        return {
            "text": "",
            "language": result.get("language", "en"),
            "duration_ms": 0,
            "word_count": 0,
            "success": False,
            "error": "Transcription service failed",
        }

    return result


@router.post("/detect-language")
async def detect_language(
    file: UploadFile = File(..., description="Audio file for language detection"),
):
    """
    Detect the spoken language from an audio file.

    Returns ISO 639-1 language code (e.g., 'en', 'hi', 'te').
    Used by the frontend to auto-set the debate language.
    """
    audio_bytes, content_type = await _read_validated_audio(file)
    result = await transcribe_audio(audio_bytes, "", content_type)

    return {
        "language": result.get("language", "en"),
        "confidence": 1.0 if result.get("success") else 0.0,
        "success": result.get("success", False),
    }


@router.get("/status")
async def transcription_status():
    """Check transcription service health and configuration."""
    return {
        "status": "available",
        "mode": STT_MODE,
        "supported_formats": ["webm", "wav", "mp3", "m4a"],
        "features": [
            "auto-language-detection",
            "filler-word-removal",
            "context-aware-prompting",
            "multilingual-support",
        ],
    }
