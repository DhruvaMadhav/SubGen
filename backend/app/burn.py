import os
import subprocess
import tempfile
import re
import struct
from typing import Dict, List, Any, Optional


def get_ffmpeg_cmd() -> str:
    """Returns path to ffmpeg executable, checking ffmpeg-full first if installed."""
    full_path = "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg"
    if os.path.exists(full_path):
        return full_path
    return "ffmpeg"


def get_ffprobe_cmd() -> str:
    """Returns path to ffprobe executable, checking ffmpeg-full first if installed."""
    full_path = "/opt/homebrew/opt/ffmpeg-full/bin/ffprobe"
    if os.path.exists(full_path):
        return full_path
    return "ffprobe"


def _has_subtitles_filter() -> bool:
    """
    Check at runtime whether FFmpeg was compiled with libass
    (i.e. the 'subtitles' filter is available).
    """
    try:
        result = subprocess.run(
            [get_ffmpeg_cmd(), "-filters"],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=5
        )
        output = result.stdout.decode(errors="ignore")
        for line in output.splitlines():
            parts = line.split()
            if len(parts) >= 2 and parts[1] == "subtitles":
                return True
        return False
    except Exception:
        return False


_subtitles_filter_available: Optional[bool] = None

def has_subtitles_filter() -> bool:
    global _subtitles_filter_available
    if _subtitles_filter_available is None or _subtitles_filter_available is False:
        _subtitles_filter_available = _has_subtitles_filter()
    return _subtitles_filter_available


def clear_filter_cache():
    global _subtitles_filter_available
    _subtitles_filter_available = None


# ---------------------------------------------------------------------------
# Color helpers
# ---------------------------------------------------------------------------

def hex_rgba_to_ass(hex_color: str, opacity: float = 1.0) -> str:
    """
    Converts standard hex color like "#6C63FF" or "rgb(108,99,255)"
    into ASS format &HAABBGGRR, where AA is transparency (00=opaque, FF=transparent).
    """
    hex_color = hex_color.strip()
    r, g, b = 255, 255, 255
    if hex_color.startswith("#"):
        color_str = hex_color.lstrip("#")
        if len(color_str) == 3:
            r = int(color_str[0] * 2, 16)
            g = int(color_str[1] * 2, 16)
            b = int(color_str[2] * 2, 16)
        elif len(color_str) >= 6:
            r = int(color_str[0:2], 16)
            g = int(color_str[2:4], 16)
            b = int(color_str[4:6], 16)
    elif hex_color.startswith("rgb"):
        digits = [int(x) for x in re.findall(r"\d+", hex_color)]
        if len(digits) >= 3:
            r, g, b = digits[0], digits[1], digits[2]

    alpha_int = int((1.0 - max(0.0, min(1.0, opacity))) * 255)
    return f"&H{alpha_int:02X}{b:02X}{g:02X}{r:02X}"


def _parse_hex_color(hex_color: str) -> tuple:
    """Parse a hex color string to (R, G, B) tuple."""
    hex_color = hex_color.strip().lstrip("#")
    if len(hex_color) == 3:
        r = int(hex_color[0] * 2, 16)
        g = int(hex_color[1] * 2, 16)
        b = int(hex_color[2] * 2, 16)
    elif len(hex_color) >= 6:
        r = int(hex_color[0:2], 16)
        g = int(hex_color[2:4], 16)
        b = int(hex_color[4:6], 16)
    else:
        r, g, b = 255, 255, 255
    return (r, g, b)


# ---------------------------------------------------------------------------
# ASS generation
# ---------------------------------------------------------------------------

def format_ass_time(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    cs = int(round((seconds % 1) * 100))
    if cs == 100:
        cs = 99
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def escape_ass_text(text: str) -> str:
    """Escape user-provided text for an ASS dialogue line."""
    return text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}").replace("\n", "\\N").replace("\r", "")


def generate_ass_dialogue_text(subtitle: Dict[str, Any], style: Dict[str, Any]) -> str:
    """Generate karaoke-timed ASS dialogue text when word timings exist."""
    words = subtitle.get("words")
    if not words:
        return escape_ass_text(subtitle["text"])

    normal_color = hex_rgba_to_ass(style.get("textColor", "#FFFFFF"), 1.0)
    highlight_color = hex_rgba_to_ass(style.get("highlightColor", "#FFD54A"), 1.0)
    cue_end = float(subtitle["end"])
    parts = []

    for index, word in enumerate(words):
        word_start = float(word["start"])
        next_start = float(words[index + 1]["start"]) if index + 1 < len(words) else cue_end
        # Karaoke durations are cumulative. Using the next word start keeps
        # every colour change aligned with speech, including short pauses.
        duration_cs = max(1, round(max(0.01, next_start - word_start) * 100))
        parts.append(
            f"{{\\1c{highlight_color}\\2c{normal_color}\\k{duration_cs}}}{escape_ass_text(str(word['text']))}"
        )

    return "".join(parts)

def generate_ass_content(subtitles: List[Dict[str, Any]], style: Dict[str, Any], width: int = 1920, height: int = 1080) -> str:
    play_res_x = width if width > 0 else 1920
    play_res_y = height if height > 0 else 1080
    scale = play_res_y / 720.0

    font_name = style.get("fontFamily", "Arial")
    font_size = max(10, int(int(style.get("fontSize", 20)) * scale))
    bold = 1 if style.get("fontWeight", "normal") == "bold" else 0
    
    text_color = hex_rgba_to_ass(style.get("textColor", "#FFFFFF"), 1.0)
    outline_color = hex_rgba_to_ass(style.get("outlineColor", "#000000"), 1.0)
    
    has_bg_box = style.get("backgroundBox", False)
    border_style = 3 if has_bg_box else 1
    bg_opacity = float(style.get("backgroundOpacity", 0.5))
    back_color = hex_rgba_to_ass(style.get("backColor", "#000000"), bg_opacity if has_bg_box else 1.0)
    
    outline_thickness = float(style.get("outlineThickness", 2.0)) * scale
    shadow_depth = float(style.get("shadow", 0.0)) * scale
    
    align_map = {"left": 1, "center": 2, "right": 3}
    alignment = align_map.get(style.get("alignment", "center"), 2)
    
    margin_v = int(int(style.get("bottomOffset", 20)) * scale)
    margin_l = int(int(style.get("safeMargin", 15)) * scale)
    margin_r = int(int(style.get("safeMargin", 15)) * scale)

    ass = []
    ass.append("[Script Info]")
    ass.append("; Script generated by SubGen")
    ass.append("ScriptType: v4.00+")
    ass.append(f"PlayResX: {play_res_x}")
    ass.append(f"PlayResY: {play_res_y}")
    ass.append("")
    ass.append("[V4+ Styles]")
    ass.append("Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding")
    
    style_line = f"Style: Default,{font_name},{font_size},{text_color},&H000000FF,{outline_color},{back_color},{bold},0,0,0,100,100,0,0,{border_style},{outline_thickness},{shadow_depth},{alignment},{margin_l},{margin_r},{margin_v},1"
    ass.append(style_line)
    ass.append("")
    ass.append("[Events]")
    ass.append("Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text")

    for sub in subtitles:
        start_t = format_ass_time(sub["start"])
        end_t = format_ass_time(sub["end"])
        text = generate_ass_dialogue_text(sub, style)
        event_line = f"Dialogue: 0,{start_t},{end_t},Default,,0,0,0,,{text}"
        ass.append(event_line)

    return "\n".join(ass)


# ---------------------------------------------------------------------------
# Pillow-based subtitle rendering fallback
# ---------------------------------------------------------------------------

def _render_subtitle_overlay(
    text: str,
    width: int,
    height: int,
    style: Dict[str, Any]
) -> bytes:
    from PIL import Image, ImageDraw, ImageFont

    img = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    font_size = int(style.get("fontSize", 20))
    scaled_font_size = max(10, int(font_size * (height / 720.0)))

    font_family = style.get("fontFamily", "Arial")
    font_weight = style.get("fontWeight", "normal")
    font = None

    font_paths = [
        f"/System/Library/Fonts/{font_family}.ttf",
        f"/System/Library/Fonts/Supplemental/{font_family}.ttf",
        f"/System/Library/Fonts/Supplemental/{font_family} Bold.ttf" if font_weight == "bold" else None,
        "/System/Library/Fonts/Helvetica.ttc",
        "/System/Library/Fonts/SFNSText.ttf",
    ]
    
    for fp in font_paths:
        if fp and os.path.exists(fp):
            try:
                font = ImageFont.truetype(fp, scaled_font_size)
                break
            except Exception:
                continue

    if font is None:
        try:
            font = ImageFont.truetype("Arial", scaled_font_size)
        except Exception:
            font = ImageFont.load_default()

    text_color_hex = style.get("textColor", "#FFFFFF")
    text_rgb = _parse_hex_color(text_color_hex)

    outline_color_hex = style.get("outlineColor", "#000000")
    outline_rgb = _parse_hex_color(outline_color_hex)
    outline_thickness = int(float(style.get("outlineThickness", 2)))

    max_text_width = int(width * 0.85)
    
    words = text.split()
    lines = []
    current_line = ""
    for word in words:
        test_line = f"{current_line} {word}".strip() if current_line else word
        bbox = draw.textbbox((0, 0), test_line, font=font)
        line_width = bbox[2] - bbox[0]
        if line_width > max_text_width and current_line:
            lines.append(current_line)
            current_line = word
        else:
            current_line = test_line
    if current_line:
        lines.append(current_line)

    if not lines:
        return img.tobytes("raw", "RGBA")

    line_spacing = float(style.get("lineSpacing", 1.3))
    line_heights = []
    line_widths = []
    for line in lines:
        bbox = draw.textbbox((0, 0), line, font=font)
        line_heights.append(bbox[3] - bbox[1])
        line_widths.append(bbox[2] - bbox[0])

    total_text_height = sum(line_heights) + int((len(lines) - 1) * (line_heights[0] if line_heights else 20) * (line_spacing - 1.0))

    bottom_offset = int(style.get("bottomOffset", 20)) * height // 720
    safe_margin = int(style.get("safeMargin", 15)) * width // 1280

    alignment = style.get("alignment", "center")

    has_bg_box = style.get("backgroundBox", False)
    bg_opacity = float(style.get("backgroundOpacity", 0.5))
    back_color_hex = style.get("backColor", "#000000")
    back_rgb = _parse_hex_color(back_color_hex)
    border_radius = int(style.get("borderRadius", 4))

    y_cursor = height - bottom_offset - total_text_height

    if has_bg_box:
        max_line_w = max(line_widths) if line_widths else 0
        pad_x, pad_y = 12, 6
        
        if alignment == "center":
            box_x = (width - max_line_w) // 2 - pad_x
        elif alignment == "left":
            box_x = safe_margin - pad_x
        else:
            box_x = width - safe_margin - max_line_w - pad_x

        box_coords = (
            box_x,
            y_cursor - pad_y,
            box_x + max_line_w + 2 * pad_x,
            y_cursor + total_text_height + pad_y
        )
        bg_color_rgba = (*back_rgb, int(bg_opacity * 255))
        draw.rounded_rectangle(box_coords, radius=border_radius, fill=bg_color_rgba)

    for i, line in enumerate(lines):
        lw = line_widths[i]
        
        if alignment == "center":
            x = (width - lw) // 2
        elif alignment == "left":
            x = safe_margin
        else:
            x = width - safe_margin - lw

        if outline_thickness > 0 and not has_bg_box:
            for dx in range(-outline_thickness, outline_thickness + 1):
                for dy in range(-outline_thickness, outline_thickness + 1):
                    if dx == 0 and dy == 0:
                        continue
                    draw.text((x + dx, y_cursor + dy), line, font=font, fill=(*outline_rgb, 255))

        shadow_depth = int(float(style.get("shadow", 0)))
        if shadow_depth > 0 and not has_bg_box:
            draw.text(
                (x + shadow_depth, y_cursor + shadow_depth),
                line, font=font, fill=(0, 0, 0, 190)
            )

        draw.text((x, y_cursor), line, font=font, fill=(*text_rgb, 255))
        
        y_cursor += int(line_heights[i] * line_spacing)

    return img.tobytes("raw", "RGBA")


def _get_video_dimensions(video_path: str) -> tuple:
    """Get video width and height using ffprobe (ensuring even dimensions for libx264)."""
    cmd = [
        get_ffprobe_cmd(), "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=width,height",
        "-of", "csv=p=0:s=x",
        video_path
    ]
    try:
        result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
        dims = result.stdout.decode().strip().split("x")
        w, h = int(dims[0]), int(dims[1])
        return (w - (w % 2)), (h - (h % 2))
    except Exception:
        return 1920, 1080


def _get_video_fps(video_path: str) -> float:
    cmd = [
        get_ffprobe_cmd(), "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=r_frame_rate",
        "-of", "csv=p=0",
        video_path
    ]
    try:
        result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
        fps_str = result.stdout.decode().strip()
        if "/" in fps_str:
            num, den = fps_str.split("/")
            return float(num) / float(den)
        return float(fps_str)
    except Exception:
        return 30.0


def _get_video_bitrate(video_path: str) -> Optional[int]:
    """Get video or container bitrate in bits/sec using ffprobe."""
    for entry in ["stream=bit_rate", "format=bit_rate"]:
        try:
            cmd = [
                get_ffprobe_cmd(), "-v", "error",
                "-select_streams", "v:0",
                "-show_entries", entry,
                "-of", "csv=p=0",
                video_path
            ]
            res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
            val = res.stdout.decode().strip()
            if val and val.isdigit() and int(val) > 0:
                return int(val)
        except Exception:
            pass
    return None


# ---------------------------------------------------------------------------
# Main burn functions
# ---------------------------------------------------------------------------

def burn_subtitles_to_video(video_path: str, subtitles: List[Dict[str, Any]], style: Dict[str, Any]) -> str:
    if has_subtitles_filter():
        return _burn_with_ass_filter(video_path, subtitles, style)
    else:
        return _burn_with_pillow_overlay(video_path, subtitles, style)


def _burn_with_ass_filter(video_path: str, subtitles: List[Dict[str, Any]], style: Dict[str, Any]) -> str:
    temp_dir = tempfile.gettempdir()
    base_name = os.path.basename(video_path)
    output_filename = f"burned_{base_name}"
    if not output_filename.endswith(".mp4"):
        output_filename = os.path.splitext(output_filename)[0] + ".mp4"
    
    output_path = os.path.join(temp_dir, output_filename)
    
    width, height = _get_video_dimensions(video_path)
    orig_bitrate = _get_video_bitrate(video_path)

    ass_content = generate_ass_content(subtitles, style, width=width, height=height)
    ass_file_path = os.path.join(temp_dir, f"subs_{os.path.splitext(base_name)[0]}.ass")
    
    with open(ass_file_path, "w", encoding="utf-8") as f:
        f.write(ass_content)

    video_rel = os.path.basename(video_path)
    ass_rel = os.path.basename(ass_file_path)
    out_rel = os.path.basename(output_path)
    
    if os.path.dirname(video_path) != temp_dir:
        import shutil
        shutil.copy2(video_path, os.path.join(temp_dir, video_rel))

    cmd = [
        get_ffmpeg_cmd(), "-y",
        "-i", video_rel,
        "-vf", f"subtitles=filename='{ass_rel}'",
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

    cmd.extend(["-c:a", "copy", out_rel])
    
    try:
        result = subprocess.run(cmd, cwd=temp_dir, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
        return output_path
    except subprocess.CalledProcessError as e:
        error_msg = e.stderr.decode() if e.stderr else "Unknown error during FFmpeg execution"
        print(f"FFmpeg command error: {error_msg}")
        raise RuntimeError(f"FFmpeg burn-in failed: {error_msg}")
    finally:
        if os.path.exists(ass_file_path):
            try:
                os.remove(ass_file_path)
            except OSError:
                pass


def _burn_with_pillow_overlay(video_path: str, subtitles: List[Dict[str, Any]], style: Dict[str, Any]) -> str:
    temp_dir = tempfile.gettempdir()
    base_name = os.path.basename(video_path)
    output_filename = f"burned_{base_name}"
    if not output_filename.endswith(".mp4"):
        output_filename = os.path.splitext(output_filename)[0] + ".mp4"

    output_path = os.path.join(temp_dir, output_filename)

    width, height = _get_video_dimensions(video_path)
    fps = _get_video_fps(video_path)

    sorted_subs = sorted(subtitles, key=lambda s: s["start"])

    overlay_cache = {}
    blank_frame = bytes(width * height * 4)

    for sub in sorted_subs:
        sub_text = sub["text"]
        if sub_text not in overlay_cache:
            overlay_cache[sub_text] = _render_subtitle_overlay(sub_text, width, height, style)

    try:
        probe_cmd = [
            get_ffprobe_cmd(), "-v", "error",
            "-show_entries", "format=duration",
            "-of", "csv=p=0",
            video_path
        ]
        probe_result = subprocess.run(probe_cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
        total_duration = float(probe_result.stdout.decode().strip())
    except Exception:
        total_duration = sorted_subs[-1]["end"] + 1.0 if sorted_subs else 10.0

    total_frames = int(total_duration * fps)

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

            active_sub = None
            for sub in sorted_subs:
                if sub["start"] <= current_time <= sub["end"]:
                    active_sub = sub
                    break

            frame_data = overlay_cache[active_sub["text"]] if active_sub else blank_frame

            try:
                process.stdin.write(frame_data)
            except (BrokenPipeError, ValueError, OSError):
                break

        try:
            process.stdin.close()
        except (BrokenPipeError, ValueError, OSError):
            pass

        stdout, stderr = process.communicate(timeout=600)

        if process.returncode != 0:
            error_msg = stderr.decode(errors="ignore") if stderr else "Unknown error"
            raise RuntimeError(f"FFmpeg overlay burn-in failed: {error_msg}")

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
