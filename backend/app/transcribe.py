import os
import subprocess
import tempfile
import re
from types import SimpleNamespace
from typing import Dict, List, Any, Tuple
from faster_whisper import WhisperModel

# Initialize Whisper model lazily to avoid startup delays
_model_instance = None

def get_whisper_model() -> WhisperModel:
    global _model_instance
    if _model_instance is None:
        model_size = os.environ.get("WHISPER_MODEL", "base")
        # On CPU, float32 is safest. int8 is faster and lighter. Let's use float32 for CPU accuracy.
        # We run it on CPU because macOS standard installations rely on CPU for CTranslate2.
        _model_instance = WhisperModel(model_size, device="cpu", compute_type="float32")
    return _model_instance

def extract_audio(input_path: str) -> str:
    """
    Extracts audio from video/audio files to a 16kHz mono WAV file
    suitable for transcription.
    """
    temp_dir = tempfile.gettempdir()
    output_path = os.path.join(temp_dir, f"subgen_audio_{os.path.basename(input_path)}.wav")
    
    # Run FFmpeg to extract audio
    # -y (overwrite), -vn (no video), -ac 1 (mono), -ar 16000 (16kHz), -c:a pcm_s16le
    cmd = [
        "ffmpeg", "-y",
        "-i", input_path,
        "-vn",
        "-ac", "1",
        "-ar", "16000",
        "-c:a", "pcm_s16le",
        output_path
    ]
    
    try:
        subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
        return output_path
    except subprocess.CalledProcessError as e:
        error_msg = e.stderr.decode() if e.stderr else "Unknown error"
        raise RuntimeError(f"FFmpeg audio extraction failed: {error_msg}")

def _ends_with_sentence_punct(text: str) -> bool:
    """Check if a word ends with sentence-ending punctuation."""
    stripped = text.rstrip()
    return stripped.endswith(('.', '!', '?', '…'))

def _ends_with_clause_punct(text: str) -> bool:
    """Check if a word ends with clause-level punctuation (weaker break signal)."""
    stripped = text.rstrip()
    return stripped.endswith((',', ';', ':', '–', '—'))


def group_words_into_subtitles(
    words: List[Any], 
    max_chars: int = 36,
    max_gap: float = 0.65,
    max_duration: float = 2.8,
    max_words: int = 7,
    min_chars: int = 12
) -> List[Dict[str, Any]]:
    """
    Groups individual words with timestamps into readable subtitle segments,
    preferring natural sentence and clause boundaries.

    Breaking priority (highest to lowest):
      1. Hard breaks: max_chars exceeded, silence gap > max_gap, duration > max_duration,
         or max_words reached
      2. Sentence breaks: word ends with . ! ? … and segment has >= min_chars
      3. Clause breaks: word ends with , ; : — and segment is >= 70% of max_chars
      4. Otherwise: keep accumulating words
    """
    if not words:
        return []

    subtitles = []
    current_segment_words = []
    current_length = 0

    for word_obj in words:
        word_text = word_obj.word
        word_start = word_obj.start
        word_end = word_obj.end

        # --- Hard breaks: check BEFORE adding the word ---
        hard_break = False

        if current_segment_words:
            # 1. Char count would be exceeded
            # Count the inter-word space too. Without this, a 42-character
            # target can visibly grow beyond the requested line length.
            added_length = len(word_text) + (1 if text_needs_space(current_segment_words[-1]["text"], word_text) else 0)
            if current_length + added_length > max_chars:
                hard_break = True

            # 2. Silence gap is too long
            prev_word = current_segment_words[-1]
            if word_start - prev_word["end"] > max_gap:
                hard_break = True

            # 3. Total duration of subtitle segment is too long
            first_word = current_segment_words[0]
            if word_end - first_word["start"] > max_duration:
                hard_break = True

            # Shorter, word-count-limited cues make the current caption track
            # the spoken phrase instead of revealing a later part of a sentence
            # and holding it on screen while the speaker pauses.
            if len(current_segment_words) >= max_words:
                hard_break = True

        if hard_break:
            subtitles.append(create_subtitle_from_words(current_segment_words))
            current_segment_words = []
            current_length = 0

        # Add word to current segment
        current_segment_words.append({
            "text": word_text,
            "start": word_start,
            "end": word_end
        })
        if len(current_segment_words) == 1:
            current_length = len(word_text.strip())
        else:
            current_length += len(word_text) + (
                1 if text_needs_space(current_segment_words[-2]["text"], word_text) else 0
            )

        # --- Soft breaks: check AFTER adding the word ---
        if len(current_segment_words) >= 2:
            # Sentence-ending punctuation → break if segment is long enough
            if _ends_with_sentence_punct(word_text) and current_length >= min_chars:
                subtitles.append(create_subtitle_from_words(current_segment_words))
                current_segment_words = []
                current_length = 0

            # Clause-level punctuation → break only when segment is getting full
            elif _ends_with_clause_punct(word_text) and current_length >= max_chars * 0.7:
                subtitles.append(create_subtitle_from_words(current_segment_words))
                current_segment_words = []
                current_length = 0

    # Commit the last segment
    if current_segment_words:
        subtitles.append(create_subtitle_from_words(current_segment_words))

    return subtitles

def create_subtitle_from_words(segment_words: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Aggregates lists of words into a single timed subtitle block.
    """
    # Join text. Whisper adds spaces, but we clean them up.
    # Whisper words usually have a leading space, e.g. " hello"
    text = ""
    for w in segment_words:
        w_text = w["text"]
        # Standardize spacing
        if text and not w_text.startswith(" ") and not text.endswith(" "):
            text += " " + w_text
        else:
            text += w_text
            
    text = text.strip()
    return {
        "start": round(segment_words[0]["start"], 3),
        "end": round(segment_words[-1]["end"], 3),
        "text": text,
        # Preserve per-word alignment for the synchronized preview and export.
        "words": [
            {
                "text": word["text"],
                "start": round(word["start"], 3),
                "end": round(word["end"], 3),
            }
            for word in segment_words
        ],
    }


def text_needs_space(previous_word: str, next_word: str) -> bool:
    """Return whether joining two Whisper words needs a separating space."""
    return bool(previous_word.strip() and next_word.strip()) and not next_word.startswith(" ") and not previous_word.endswith(" ")


def normalize_word_timestamps(words: List[Any]) -> List[Any]:
    """Correct implausibly long Faster-Whisper word spans.

    Word timestamps occasionally stretch one short word across a pause.  That
    makes a single-word cue appear several seconds before it is spoken. When a
    span is implausibly long for the word itself, retain its end timestamp and
    move its start near that endpoint; Whisper's word-end alignment is usually
    the more dependable side of this failure mode.
    """
    normalized = []
    for word in words:
        text = str(word.word)
        start = float(word.start)
        end = max(start, float(word.end))
        letters = re.sub(r"[^\w]", "", text, flags=re.UNICODE)

        # 0.35–1.0s covers normal spoken words while flagging multi-second
        # timestamps such as a 5-second span for "something".
        expected_max_duration = min(1.0, max(0.35, 0.20 + len(letters) * 0.07))
        if end - start > expected_max_duration * 1.75:
            start = max(start, end - expected_max_duration)

        normalized.append(SimpleNamespace(word=text, start=start, end=end))
    return normalized

def transcribe_file(file_path: str, max_chars: int = 36) -> Tuple[List[Dict[str, Any]], str, float]:
    """
    Extracts audio, transcribes it, groups segments, and gathers stats.
    Returns: (subtitles, detected_language, total_duration)
    """
    audio_path = None
    try:
        # 1. Extract audio
        audio_path = extract_audio(file_path)
        
        # 2. Transcribe
        model = get_whisper_model()
        # Use word_timestamps=True to get word-level alignment
        segments, info = model.transcribe(audio_path, word_timestamps=True, beam_size=5)
        
        all_words = []
        for segment in segments:
            if segment.words:
                all_words.extend(segment.words)
            else:
                # Fallback if word_timestamps was somehow not returned
                # Treat the segment as a list of pseudo-words
                # splitting by space and distributing time
                words_list = segment.text.strip().split()
                if not words_list:
                    continue
                seg_dur = segment.end - segment.start
                word_dur = seg_dur / len(words_list)
                for idx, w in enumerate(words_list):
                    class PseudoWord:
                        word = w
                        start = segment.start + (idx * word_dur)
                        end = segment.start + ((idx + 1) * word_dur)
                    all_words.append(PseudoWord())

        # 3. Repair occasional excessively long word timestamps before
        # grouping them into subtitle cues.
        all_words = normalize_word_timestamps(all_words)
        subtitles = group_words_into_subtitles(all_words, max_chars=max_chars)
        
        # Add index numbers
        for idx, sub in enumerate(subtitles):
            sub["id"] = idx + 1

        detected_language = info.language_probability
        # Standardize language code to capital name (e.g. "en" -> "English")
        lang_code = info.language
        lang_map = {
            "en": "English", "es": "Spanish", "fr": "French", "de": "German",
            "it": "Italian", "pt": "Portuguese", "nl": "Dutch", "ru": "Russian",
            "zh": "Chinese", "ja": "Japanese", "ko": "Korean", "ar": "Arabic"
        }
        language_name = lang_map.get(lang_code, lang_code.upper() if lang_code else "Unknown")
        
        total_duration = info.duration
        
        return subtitles, language_name, total_duration
        
    finally:
        # Cleanup audio path
        if audio_path and os.path.exists(audio_path):
            try:
                os.remove(audio_path)
            except OSError:
                pass
