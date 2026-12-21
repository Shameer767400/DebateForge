import os
import threading
import unittest
from unittest.mock import AsyncMock, Mock, patch

from services import whisper_service as speech


class SpeechRecovery(unittest.IsolatedAsyncioTestCase):
    async def test_model_inference_runs_off_the_request_loop(self):
        loop_thread = threading.get_ident()
        with patch.object(speech, "_run_local_whisper", side_effect=lambda *_: threading.get_ident()):
            worker = await speech._transcribe_local(b"x" * 3000)
        self.assertNotEqual(worker, loop_thread)

    async def test_retry_without_topic_keeps_original_audio(self):
        model = Mock()
        model.transcribe.side_effect = [{"text": ""}, {"text": "Public buses.", "language": "en"}]
        with patch.object(speech, "get_whisper_model", return_value=model):
            result = await speech._transcribe_local(b"x" * 3000, "Buses")
        self.assertTrue(result["success"])
        self.assertEqual(result["text"], "Public buses.")
        first, second = model.transcribe.call_args_list
        self.assertEqual(first.args, second.args)
        self.assertIsNone(second.kwargs["initial_prompt"])
        self.assertFalse(os.path.exists(first.args[0]))

    async def test_empty_transcript_never_counts_as_speech(self):
        model = Mock()
        model.transcribe.return_value = {"text": "   "}
        with patch.object(speech, "get_whisper_model", return_value=model):
            result = await speech._transcribe_local(b"x" * 3000)
        self.assertFalse(result["success"])
        self.assertEqual(model.transcribe.call_count, 1)

    async def test_empty_gemini_text_allows_fallback(self):
        model = Mock()
        model.generate_content_async = AsyncMock(return_value=Mock(text="LANG: en\nTEXT:"))
        with patch.object(speech, "_gemini_key", "test"), \
             patch.object(speech, "genai", Mock(GenerativeModel=Mock(return_value=model)), create=True), \
             patch.object(speech, "USE_LOCAL_STT", False), \
             patch.object(speech, "_transcribe_openai_whisper", new_callable=AsyncMock) as fallback:
            fallback.return_value = {"text": "A real argument", "success": True}
            result = await speech.transcribe_audio(b"x" * 3000)
        model.generate_content_async.assert_awaited_once()
        fallback.assert_awaited_once()
        self.assertEqual(result["text"], "A real argument")
