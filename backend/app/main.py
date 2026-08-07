import os
import uuid
import shutil
import re
import asyncio
import subprocess
import json
from typing import Dict, List, Any
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

# Import modules from our app
from app.transcribe import transcribe_file
from app.burn import (
    burn_subtitles_to_video,
    generate_ass_content,
    has_subtitles_filter,
    get_ffmpeg_cmd,
    _burn_with_pillow_overlay,
    _get_video_dimensions,
    _get_video_fps,
    _get_video_bitrate,
    _render_subtitle_overlay,
)
from app.subtitle_style import resolve_cue_style, resolve_style
from app.nlp import (
    get_word_count,
    calculate_reading_time,
    calculate_speaking_speed,
    generate_ai_analysis
)

app = FastAPI(title="SubGen Backend", description="Fast. Accurate. Beautiful Subtitles.")

# Allow CORS for local development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Shared memory stores
ACTIVE_FILES: Dict[str, Dict[str, Any]] = {}
TASKS: Dict[str, Dict[str, Any]] = {}

# Ensure static directories exist
TEMP_DIR = os.environ.get("SUBGEN_TEMP_DIR", "/tmp/subgen" if os.name != "nt" else "C:\\temp\\subgen")
os.makedirs(TEMP_DIR, exist_ok=True)

class BurnRequest(BaseModel):
    file_id: str
    subtitles: List[Dict[str, Any]]
    style: Dict[str, Any]

def srt_time_format(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int(round((seconds % 1) * 1000))
    if ms == 1000:
        ms = 999
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

def vtt_time_format(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int(round((seconds % 1) * 1000))
    if ms == 1000:
        ms = 999
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"

def generate_srt(subtitles: List[Dict[str, Any]]) -> str:
    lines = []
    for idx, sub in enumerate(subtitles):
        lines.append(str(idx + 1))
        lines.append(f"{srt_time_format(sub['start'])} --> {srt_time_format(sub['end'])}")
        lines.append(sub['text'])
        lines.append("")
    return "\n".join(lines)

def generate_vtt(subtitles: List[Dict[str, Any]]) -> str:
    lines = ["WEBVTT", ""]
    for idx, sub in enumerate(subtitles):
        lines.append(str(idx + 1))
        lines.append(f"{vtt_time_format(sub['start'])} --> {vtt_time_format(sub['end'])}")
        lines.append(sub['text'])
        lines.append("")
    return "\n".join(lines)

def generate_txt(subtitles: List[Dict[str, Any]]) -> str:
    return " ".join([sub["text"] for sub in subtitles])

async def track_ffmpeg_progress(task_id: str, video_path: str, subtitles: List[Dict[str, Any]], style: Dict[str, Any]):
    """
    Runs FFmpeg subtitle burn-in in a separate process,
    parses stderr for progress updates, and stores results.
    
    Automatically selects the best rendering method:
      - ASS filter path (fast, requires libass)
      - Pillow overlay path (universal fallback)
    """
    TASKS[task_id] = {
        "status": "processing",
        "progress": 0,
        "result_url": None,
        "error": None
    }
    
    try:
        # Determine total duration for progress parsing
        file_id = None
        for fid, fmeta in ACTIVE_FILES.items():
            if fmeta["path"] == video_path:
                file_id = fid
                break
        
        duration = ACTIVE_FILES[file_id]["duration"] if file_id else 60.0
        if duration <= 0:
            duration = 60.0

        # Output MP4 file path
        output_filename = f"burned_{task_id}.mp4"
        output_path = os.path.join(TEMP_DIR, output_filename)

        if has_subtitles_filter():
            # ── Primary path: ASS filter (fast, high quality) ──
            await _burn_with_ass_filter_async(
                task_id, video_path, subtitles, style,
                duration, output_path, output_filename
            )
        else:
            # ── Fallback path: Pillow overlay (universal) ──
            print("FFmpeg 'subtitles' filter not available — using Pillow overlay fallback")
            await _burn_with_pillow_overlay_async(
                task_id, video_path, subtitles, style,
                duration, output_path
            )

    except Exception as e:
        TASKS[task_id]["status"] = "failed"
        TASKS[task_id]["error"] = str(e)
        print(f"Subtitles burn failed: {e}")


async def _burn_with_ass_filter_async(
    task_id: str, video_path: str, subtitles: List[Dict[str, Any]],
    style: Dict[str, Any], duration: float, output_path: str, output_filename: str
):
    """ASS-based burn-in with real-time progress monitoring."""
    ass_path = os.path.join(TEMP_DIR, f"subs_{task_id}.ass")

    try:
        # Get video dimensions and bitrate to render ASS subtitles at native video resolution and match original file size
        width, height = _get_video_dimensions(video_path)
        orig_bitrate = _get_video_bitrate(video_path)
        ass_content = generate_ass_content(subtitles, style, width=width, height=height)
        with open(ass_path, "w", encoding="utf-8") as f:
            f.write(ass_content)

        # Verify video file is in Temp directory, else copy it
        video_name = os.path.basename(video_path)
        if os.path.dirname(video_path) != TEMP_DIR:
            shutil.copy2(video_path, os.path.join(TEMP_DIR, video_name))

        # Build command with -progress pipe:1 for unbuffered real-time progress reporting
        ass_filename = os.path.basename(ass_path)
        subtitle_filter = f"subtitles=filename='{ass_filename}'"
        cmd = [
            get_ffmpeg_cmd(), "-y",
            "-progress", "pipe:1",
            "-i", video_name,
            "-vf", subtitle_filter,
            "-c:v", "libx264",
            "-crf", "8",
            "-preset", "slow",
            "-pix_fmt", "yuv420p",
            "-colorspace", "bt709",
            "-color_primaries", "bt709",
            "-color_trc", "bt709",
        ]

        if orig_bitrate and orig_bitrate > 0:
            cmd.extend(["-b:v", str(orig_bitrate), "-maxrate", str(int(orig_bitrate * 1.5)), "-bufsize", str(int(orig_bitrate * 2))])

        cmd.extend(["-c:a", "copy", output_filename])

        # Start FFmpeg process
        process = await asyncio.create_subprocess_exec(
            *cmd,
            cwd=TEMP_DIR,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE
        )

        # Read stdout stream line by line to extract timing info
        stderr_lines = []

        while True:
            line_bytes = await process.stdout.readline()
            if not line_bytes:
                break

            line = line_bytes.decode(errors="ignore").strip()
            if line.startswith("out_time_us="):
                try:
                    us_val = int(line.split("=")[1])
                    if us_val > 0 and duration > 0:
                        current_time = us_val / 1_000_000.0
                        progress_pct = int((current_time / duration) * 100)
                        TASKS[task_id]["progress"] = min(99, max(1, progress_pct))
                except ValueError:
                    pass
            elif line.startswith("out_time="):
                try:
                    t_str = line.split("=")[1].strip()
                    parts = t_str.split(":")
                    if len(parts) == 3:
                        h, m, s = float(parts[0]), float(parts[1]), float(parts[2])
                        current_time = h * 3600 + m * 60 + s
                        if current_time > 0 and duration > 0:
                            progress_pct = int((current_time / duration) * 100)
                            TASKS[task_id]["progress"] = min(99, max(1, progress_pct))
                except Exception:
                    pass

        # Wait for execution to finish
        stdout, stderr = await process.communicate()

        if process.returncode == 0:
            TASKS[task_id]["status"] = "completed"
            TASKS[task_id]["progress"] = 100
            TASKS[task_id]["result_path"] = output_path
            TASKS[task_id]["result_url"] = f"/api/download/video/{task_id}"
        else:
            err_msg = "".join(stderr_lines).strip()
            if not err_msg and stderr:
                err_msg = stderr.decode().strip()
            if not err_msg:
                err_msg = "FFmpeg process failed with exit code " + str(process.returncode)
            TASKS[task_id]["status"] = "failed"
            TASKS[task_id]["error"] = f"FFmpeg error: {err_msg}"
            print(f"FFmpeg task failed: {err_msg}")

    finally:
        if os.path.exists(ass_path):
            try:
                os.remove(ass_path)
            except OSError:
                pass


async def _burn_with_pillow_overlay_async(
    task_id: str, video_path: str, subtitles: List[Dict[str, Any]],
    style: Dict[str, Any], duration: float, output_path: str
):
    """
    Pillow-based burn-in: renders subtitle overlays as transparent RGBA frames,
    pipes them to FFmpeg's overlay filter. Works with ANY FFmpeg build.
    Reports progress based on frames written.
    """
    loop = asyncio.get_event_loop()

    try:
        # Run the CPU-intensive work in a thread to avoid blocking the event loop
        result_path = await loop.run_in_executor(
            None,
            _pillow_burn_sync,
            task_id, video_path, subtitles, style, duration, output_path
        )

        TASKS[task_id]["status"] = "completed"
        TASKS[task_id]["progress"] = 100
        TASKS[task_id]["result_path"] = result_path
        TASKS[task_id]["result_url"] = f"/api/download/video/{task_id}"

    except Exception as e:
        TASKS[task_id]["status"] = "failed"
        TASKS[task_id]["error"] = str(e)
        print(f"Pillow overlay burn failed: {e}")


def _pillow_burn_sync(
    task_id: str, video_path: str, subtitles: List[Dict[str, Any]],
    style: Dict[str, Any], duration: float, output_path: str
) -> str:
    """Synchronous Pillow overlay burn — runs in a thread executor."""
    width, height = _get_video_dimensions(video_path)
    fps = _get_video_fps(video_path)

    sorted_subs = sorted(subtitles, key=lambda s: s["start"])

    # Pre-render unique subtitle overlays
    base_style = resolve_style(style)
    overlay_cache = {}
    blank_frame = bytes(width * height * 4)

    for sub in sorted_subs:
        sub_text = sub["text"]
        resolved_style = resolve_cue_style(sub, base_style)
        cache_key = (sub_text, json.dumps(resolved_style, sort_keys=True))
        if cache_key not in overlay_cache:
            overlay_cache[cache_key] = _render_subtitle_overlay(sub_text, width, height, resolved_style)

    total_frames = int(duration * fps)
    if total_frames <= 0:
        total_frames = 1

    # FFmpeg command: overlay RGBA rawvideo pipe onto original video
    cmd = [
        get_ffmpeg_cmd(), "-y",
        "-i", video_path,
        "-f", "rawvideo",
        "-pix_fmt", "rgba",
        "-s", f"{width}x{height}",
        "-r", str(fps),
        "-i", "pipe:0",
        "-filter_complex", "[0:v][1:v]overlay=0:0:format=auto[out]",
        "-map", "[out]",
        "-map", "0:a?",
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "23",
        "-c:a", "copy",
        "-shortest",
        output_path
    ]

    process = subprocess.Popen(
        cmd,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE
    )

    try:
        for frame_idx in range(total_frames):
            current_time = frame_idx / fps

            # Find active subtitle for this timestamp
            active_sub = None
            for sub in sorted_subs:
                if sub["start"] <= current_time <= sub["end"]:
                    active_sub = sub
                    break

            if active_sub:
                resolved_style = resolve_cue_style(active_sub, base_style)
                cache_key = (active_sub["text"], json.dumps(resolved_style, sort_keys=True))
                frame_data = overlay_cache[cache_key]
            else:
                frame_data = blank_frame

            try:
                process.stdin.write(frame_data)
            except (BrokenPipeError, ValueError, OSError):
                break

            # Report progress every 10 frames for smooth UI updates
            if frame_idx % 10 == 0:
                progress_pct = int((frame_idx / total_frames) * 100)
                TASKS[task_id]["progress"] = min(99, max(1, progress_pct))

        try:
            process.stdin.close()
        except (BrokenPipeError, ValueError, OSError):
            pass

        stdout, stderr = process.communicate(timeout=600)

        if process.returncode != 0:
            error_msg = stderr.decode(errors="ignore") if stderr else "Unknown error"
            raise RuntimeError(f"FFmpeg overlay failed: {error_msg}")

        return output_path

    except Exception as e:
        if process.poll() is None:
            process.kill()
            process.wait()
        if not isinstance(e, RuntimeError):
            stderr_out = ""
            if process.stderr:
                try:
                    stderr_out = process.stderr.read().decode(errors="ignore")
                except Exception:
                    pass
            if stderr_out:
                raise RuntimeError(f"FFmpeg overlay failed: {stderr_out}")
        raise


@app.post("/api/upload")
async def upload_file(
    file: UploadFile = File(...),
    max_chars: int = Form(36)
):
    # Validate supported formats
    filename = file.filename
    ext = os.path.splitext(filename)[1].lower().lstrip(".")
    allowed_exts = {"mp4", "mkv", "mov", "avi", "mp3", "wav", "m4a"}
    if ext not in allowed_exts:
        raise HTTPException(status_code=400, detail=f"Unsupported format: {ext}")
        
    file_id = str(uuid.uuid4())
    save_path = os.path.join(TEMP_DIR, f"{file_id}_{filename}")
    
    # Save the uploaded file
    try:
        with open(save_path, "wb") as f:
            shutil.copyfileobj(file.file, f)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save file: {str(e)}")
        
    # Get basic file stats
    file_size = os.path.getsize(save_path)
    
    try:
        # Run Whisper Speech Transcription
        subtitles, language, duration = transcribe_file(save_path, max_chars=max_chars)
        
        # Concatenate text transcript
        full_transcript = generate_txt(subtitles)
        word_count = get_word_count(full_transcript)
        reading_time = calculate_reading_time(word_count)
        speaking_speed = calculate_speaking_speed(word_count, duration)
        
        # Generate summary and chapters (local fallback or Gemini AI)
        nlp_analysis = await generate_ai_analysis(full_transcript, subtitles)
        
        # Save mapping to ACTIVE_FILES
        ACTIVE_FILES[file_id] = {
            "id": file_id,
            "filename": filename,
            "size": file_size,
            "duration": duration,
            "path": save_path,
            "subtitles": subtitles
        }
        
        return {
            "file_id": file_id,
            "filename": filename,
            "size": file_size,
            "duration": round(duration, 1),
            "language": language,
            "subtitles": subtitles,
            "transcript": full_transcript,
            "summary": nlp_analysis["summary"],
            "chapters": nlp_analysis["chapters"],
            "word_count": word_count,
            "reading_time_min": reading_time,
            "speaking_speed_wpm": speaking_speed
        }
        
    except Exception as e:
        # Clean up files in case of failure
        if os.path.exists(save_path):
            os.remove(save_path)
        raise HTTPException(status_code=500, detail=f"Transcription processing failed: {str(e)}")

@app.post("/api/burn")
async def burn_subtitles(request: BurnRequest, background_tasks: BackgroundTasks):
    file_id = request.file_id
    if file_id not in ACTIVE_FILES:
        raise HTTPException(status_code=404, detail="File ID not found. Re-upload file.")
        
    video_meta = ACTIVE_FILES[file_id]
    task_id = str(uuid.uuid4())
    
    # Run the burn-in as a background process so the HTTP request returns instantly
    background_tasks.add_task(
        track_ffmpeg_progress, 
        task_id, 
        video_meta["path"], 
        request.subtitles, 
        request.style
    )
    
    return {
        "task_id": task_id,
        "status": "pending"
    }

@app.get("/api/burn/status/{task_id}")
async def get_burn_status(task_id: str):
    if task_id not in TASKS:
        raise HTTPException(status_code=404, detail="Task ID not found")
    return TASKS[task_id]

@app.post("/api/download/format")
async def download_subtitle_format(
    format: str = Form(...),
    subtitles_json: str = Form(...),
    style_json: str = Form(None)
):
    """
    Generates and returns the subtitle text file in requested format.
    Format can be: srt, vtt, ass, txt
    """
    import json
    try:
        subtitles = json.loads(subtitles_json)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid subtitles JSON payload")
        
    content = ""
    filename = f"subtitles.{format}"
    media_type = "text/plain"
    
    if format == "srt":
        content = generate_srt(subtitles)
        media_type = "application/x-subrip"
    elif format == "vtt":
        content = generate_vtt(subtitles)
        media_type = "text/vtt"
    elif format == "txt":
        content = generate_txt(subtitles)
        media_type = "text/plain"
    elif format == "ass":
        style = {}
        if style_json:
            try:
                style = json.loads(style_json)
            except Exception:
                pass
        content = generate_ass_content(subtitles, style)
        media_type = "text/x-ssa"
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported format: {format}")
        
    # Write to temp file and return as attachment
    temp_path = os.path.join(TEMP_DIR, f"{uuid.uuid4()}_{filename}")
    with open(temp_path, "w", encoding="utf-8") as f:
        f.write(content)
        
    return FileResponse(
        path=temp_path,
        media_type=media_type,
        filename=filename,
        background=BackgroundTasks().add_task(lambda: os.remove(temp_path) if os.path.exists(temp_path) else None)
    )

@app.get("/api/download/video/{task_id}")
async def download_burned_video(task_id: str):
    if task_id not in TASKS or TASKS[task_id]["status"] != "completed":
        raise HTTPException(status_code=404, detail="Burned video not ready or task not found")
        
    video_path = TASKS[task_id]["result_path"]
    if not os.path.exists(video_path):
        raise HTTPException(status_code=404, detail="File has expired or is missing")
        
    return FileResponse(
        path=video_path,
        media_type="video/mp4",
        filename=os.path.basename(video_path)
    )
