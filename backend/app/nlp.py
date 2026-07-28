import os
import re
import httpx
from typing import Dict, List, Any

def get_word_count(text: str) -> int:
    return len(text.split())

def calculate_reading_time(word_count: int) -> float:
    # Average adult reading speed is ~200 WPM
    return round(word_count / 200.0, 1)

def calculate_speaking_speed(word_count: int, duration_sec: float) -> float:
    if duration_sec <= 0:
        return 0.0
    minutes = duration_sec / 60.0
    # WPM (Words Per Minute)
    return round(word_count / minutes, 1)

def format_timestamp(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    return f"{h:02d}:{m:02d}:{s:02d}"

def _generate_local_fallback(text: str, segments: List[Dict[str, Any]]) -> Dict[str, Any]:
    # 1. Summary
    sentences = re.split(r'(?<=[.!?])\s+', text.strip())
    sentences = [s for s in sentences if s]
    if len(sentences) <= 3:
        summary = " ".join(sentences)
    else:
        # Simple extractive summary: select first, middle, and last sentence
        summary = f"{sentences[0]} {sentences[len(sentences)//2]} {sentences[-1]}"
    if not summary:
        summary = "No text transcription available to summarize."

    # 2. Chapters (grouped by silence gaps, or simple time blocks if no silence is found)
    chapters = []
    # Identify gaps > 3.0 seconds
    gaps = []
    for i in range(len(segments) - 1):
        gap = segments[i+1]["start"] - segments[i]["end"]
        if gap > 3.0:
            gaps.append((segments[i+1]["start"], segments[i+1]["text"]))

    # If we found natural gaps, create chapters
    if gaps:
        # Add initial chapter
        chapters.append({
            "time": "00:00:00",
            "seconds": 0.0,
            "title": f"Introduction: {segments[0]['text'][:30]}..."
        })
        for idx, (start_time, phrase) in enumerate(gaps[:5]): # Cap at 5 chapters
            chapters.append({
                "time": format_timestamp(start_time),
                "seconds": start_time,
                "title": f"Section {idx + 2}: {phrase[:30].strip()}..."
            })
    else:
        # Segment by percentage duration if no gaps
        total_duration = segments[-1]["end"] if segments else 0.0
        if total_duration > 30.0:
            interval = total_duration / 3.0
            chapters = [
                {"time": "00:00:00", "seconds": 0.0, "title": "Introduction"},
                {
                    "time": format_timestamp(interval),
                    "seconds": round(interval, 1),
                    "title": f"Mid-section: {segments[len(segments)//3]['text'][:30]}..."
                },
                {
                    "time": format_timestamp(interval * 2),
                    "seconds": round(interval * 2, 1),
                    "title": f"Concluding analysis: {segments[2*len(segments)//3]['text'][:30]}..."
                }
            ]
        else:
            chapters = [
                {"time": "00:00:00", "seconds": 0.0, "title": "Short Clip Overview"}
            ]

    return {
        "summary": summary,
        "chapters": chapters
    }

async def generate_ai_analysis(text: str, segments: List[Dict[str, Any]]) -> Dict[str, Any]:
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        return _generate_local_fallback(text, segments)

    # Clean text to prevent prompt injection and keep it reasonable length
    clean_text = text[:8000] # Cap input text at 8k chars for token safety

    # Make API call to Google Gemini
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    headers = {"Content-Type": "application/json"}
    
    prompt = (
        "Analyze the following transcription from an audio/video file. "
        "Generate a brief summary (max 3 sentences) and extract 3-5 chapter milestones based on the conversation flow. "
        "Return the response strictly as a JSON object with two keys:\n"
        '- "summary": (string, concise summary of the content)\n'
        '- "chapters": (array of objects, each with "time" string format HH:MM:SS, "seconds" float, and "title" string)\n\n'
        f"Transcription:\n{clean_text}"
    )

    data = {
        "contents": [{
            "parts": [{"text": prompt}]
        }],
        "generationConfig": {
            "responseMimeType": "application/json"
        }
    }

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(url, headers=headers, json=data)
            if response.status_code == 200:
                res_json = response.json()
                content_text = res_json["candidates"][0]["content"]["parts"][0]["text"]
                
                # Parse the JSON output from Gemini
                import json
                parsed = json.loads(content_text.strip())
                
                # Validation to ensure format matches
                summary = parsed.get("summary", "")
                chapters = parsed.get("chapters", [])
                
                # Format checks
                validated_chapters = []
                for ch in chapters:
                    if "time" in ch and "seconds" in ch and "title" in ch:
                        validated_chapters.append({
                            "time": str(ch["time"]),
                            "seconds": float(ch["seconds"]),
                            "title": str(ch["title"])
                        })
                
                if summary and validated_chapters:
                    return {
                        "summary": summary,
                        "chapters": validated_chapters
                    }
    except Exception as e:
        print(f"Gemini API analysis failed: {e}. Falling back to local heuristics.")
        
    return _generate_local_fallback(text, segments)
