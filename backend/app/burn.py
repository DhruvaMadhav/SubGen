import json
import os
import subprocess
import tempfile
import re
import struct
from typing import Dict, List, Any, Optional, Tuple

from app.subtitle_style import (
    REFERENCE_HEIGHT,
    clamp,
    report_style_support,
    resolve_cue_style,
    resolve_geometry,
    resolve_style,
    subtitle_tokens,
    to_number,
    wrap_tokens,
)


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


# Every style property the ASS writer below consumes. Anything present in
# shared/subtitle-style.json but missing from this set is reported by
# report_style_support() rather than quietly dropped.
ASS_MAPPED_STYLE_KEYS = frozenset({
    "fontFamily", "fontSize", "fontWeight", "italic", "underline", "uppercase",
    "letterSpacing", "wordSpacing", "lineSpacing", "maxCharsPerLine", "maxLines",
    "colorMode", "textColor", "textOpacity", "gradientColor", "gradientDirection",
    "highlightEnabled", "highlightColor", "highlightScale", "highlightBold", "highlightAnimation",
    "outlineEnabled", "outlineColor", "outlineThickness",
    "shadowEnabled", "shadowColor", "shadowOffsetX", "shadowOffsetY", "shadowBlur",
    "backgroundStyle", "backColor", "backgroundOpacity", "paddingX", "paddingY",
    "position", "alignment", "horizontalOffset", "verticalOffset", "bottomOffset",
    "safeMargin", "maxWidth", "entranceAnimation", "animationDuration",
})

# libass gives a line a box roughly this tall relative to the font size. Used to
# size the invisible spacer glyph that emulates the preview's CSS line-height.
_ASS_LINE_METRIC_RATIO = 1.2

# ASS grid: 1-3 bottom, 4-6 middle, 7-9 top; left/centre/right within each row.
_ALIGNMENT_GRID = {
    "bottom": {"left": 1, "center": 2, "right": 3},
    "center": {"left": 4, "center": 5, "right": 6},
    "top": {"left": 7, "center": 8, "right": 9},
}

# Matches the translateY() distances in the @keyframes subtitle-* rules.
_ENTRANCE_TRAVEL = {"slideUp": 18.0, "slideDown": -18.0, "bounce": 20.0}
_ENTRANCE_ZOOM = {"zoom": 82.0, "pop": 70.0}

_TRANSPARENT = "&HFF000000"

# Roughly one frame. Gaps shorter than this are folded into the neighbouring
# word rather than becoming their own dialogue event.
_MIN_SEGMENT = 0.04


def _num(value: float) -> str:
    """Compact fixed-point number for an ASS tag."""
    text = f"{value:.2f}".rstrip("0").rstrip(".")
    return "0" if text in ("", "-", "-0") else text


def _is_bold(style: Dict[str, Any]) -> bool:
    weight = style.get("fontWeight", 400)
    try:
        return int(weight) >= 600
    except (TypeError, ValueError):
        return str(weight).lower() in ("bold", "bolder")


def _background_enabled(style: Dict[str, Any]) -> bool:
    return str(style.get("backgroundStyle") or "none") != "none"


def _mix_hex(start_hex: str, end_hex: str, ratio: float) -> str:
    start_rgb = _parse_hex_color(start_hex)
    end_rgb = _parse_hex_color(end_hex)
    mixed = [round(a + (b - a) * ratio) for a, b in zip(start_rgb, end_rgb)]
    return "#{:02X}{:02X}{:02X}".format(*mixed)


def generate_ass_style_body(style: Dict[str, Any], scale: float, geometry, box: bool = False) -> str:
    """
    One resolved cue style as the body of an ASS `Style:` line (everything after
    the style name, which is assigned when the style is registered).

    Two flavours are produced per cue. The text flavour draws the glyphs with
    their outline (BorderStyle 1). The box flavour draws the same text with a
    fully transparent fill and BorderStyle 3, which makes libass paint an opaque
    panel behind it — that is the background box. Rendering them as two layered
    events is what lets the export keep the outline *and* the background at the
    same time, exactly as the preview does.
    """
    opacity = clamp(to_number(style.get("textOpacity"), 1), 0.0, 1.0)
    font_name = str(style.get("fontFamily") or "Arial")
    font_size = max(1, int(round(to_number(style.get("fontSize"), 24) * scale)))
    bold = -1 if _is_bold(style) else 0
    italic = -1 if style.get("italic") else 0
    underline = -1 if style.get("underline") else 0
    spacing = to_number(style.get("letterSpacing"), 0) * scale
    alignment = _ALIGNMENT_GRID[geometry.vertical][geometry.text_align]

    if box:
        primary = _TRANSPARENT
        outline_colour = hex_rgba_to_ass(
            style.get("backColor", "#000000"),
            clamp(to_number(style.get("backgroundOpacity"), 0.5), 0.0, 1.0) * opacity,
        )
        back_colour = _TRANSPARENT
        border_style = 3
        # libass pads the box by a single value on every side; the preview has
        # separate X/Y padding, so the mean is the closest single number.
        border = (to_number(style.get("paddingX"), 12) + to_number(style.get("paddingY"), 6)) / 2 * scale
    else:
        primary = hex_rgba_to_ass(style.get("textColor", "#FFFFFF"), opacity)
        outline_colour = hex_rgba_to_ass(style.get("outlineColor", "#000000"), opacity)
        # BackColour is the drop-shadow colour for BorderStyle 1.
        back_colour = hex_rgba_to_ass(style.get("shadowColor", "#000000"), opacity)
        border_style = 1
        border = to_number(style.get("outlineThickness"), 2) * scale if style.get("outlineEnabled", True) is not False else 0.0

    # Margins live on the events so that cues sharing a look also share a style.
    # Shadow is applied inline per event, which allows separate X and Y offsets.
    return (
        f"{font_name},{font_size},{primary},{primary},{outline_colour},{back_colour},"
        f"{bold},{italic},{underline},0,100,100,{_num(spacing)},0,"
        f"{border_style},{_num(max(0.0, border))},0,{alignment},0,0,0,1"
    )


def _register_style(cache: Dict[str, str], lines: List[str], body: str, prefix: str) -> str:
    """Give identical styles a single ASS entry."""
    if body in cache:
        return cache[body]
    name = f"{prefix}{len(cache)}"
    cache[body] = name
    lines.append(f"Style: {name},{body}")
    return name


def _highlight_segments(
    subtitle: Dict[str, Any], tokens: List[Dict[str, Any]], style: Dict[str, Any]
) -> List[Tuple[float, float, Optional[int]]]:
    """
    Split a cue into (start, end, active token index) slices.

    The preview highlights exactly one word at a time and drops back to the
    normal colour in the gaps between words, so the export emits one dialogue
    event per slice instead of an ASS karaoke sweep — a `\\k` sweep would leave
    every word already spoken stuck in the highlight colour.
    """
    start = to_number(subtitle.get("start"), 0.0)
    end = max(start, to_number(subtitle.get("end"), start))

    timed = bool(tokens) and tokens[0].get("start") is not None
    if not timed or style.get("highlightEnabled") is False:
        return [(start, end, None)]

    segments: List[Tuple[float, float, Optional[int]]] = []
    cursor = start
    for index, token in enumerate(tokens):
        word_start = clamp(to_number(token.get("start"), start), start, end)
        word_end = clamp(to_number(token.get("end"), word_start), word_start, end)
        if word_start > cursor + _MIN_SEGMENT:
            segments.append((cursor, word_start, None))
            cursor = word_start
        else:
            # Absorb sub-frame gaps. Segments must tile the cue exactly or the
            # subtitle blinks out of existence between two words.
            word_start = cursor
        if word_end > word_start:
            segments.append((word_start, word_end, index))
            cursor = word_end

    if not segments:
        return [(start, end, None)]
    if end > cursor + _MIN_SEGMENT:
        segments.append((cursor, end, None))
    else:
        last_start, _, last_active = segments[-1]
        segments[-1] = (last_start, end, last_active)
    return segments


def _cue_events(
    subtitle: Dict[str, Any],
    style: Dict[str, Any],
    geometry,
    scale: float,
    play_res_x: int,
    play_res_y: int,
    text_style: str,
    box_style: Optional[str],
) -> List[str]:
    """Dialogue lines for one cue: an optional background panel plus the text."""
    tokens = subtitle_tokens(subtitle)
    lines = wrap_tokens(tokens, style)
    if not lines:
        return []

    opacity = clamp(to_number(style.get("textOpacity"), 1), 0.0, 1.0)
    font_size = max(1, int(round(to_number(style.get("fontSize"), 24) * scale)))
    primary = hex_rgba_to_ass(style.get("textColor", "#FFFFFF"), opacity)
    outline_colour = hex_rgba_to_ass(style.get("outlineColor", "#000000"), opacity)
    highlight_colour = hex_rgba_to_ass(style.get("highlightColor", "#FFD54A"), opacity)
    uppercase = bool(style.get("uppercase"))
    bold_by_default = _is_bold(style)
    underline_by_default = bool(style.get("underline"))

    # ── Margins and anchor ────────────────────────────────────────────────
    margin_left = max(0, int(round(geometry.margin_left * scale)))
    margin_right = max(0, int(round(geometry.margin_right * scale)))
    edge_margin = (geometry.margin_top if geometry.vertical == "top" else geometry.margin_bottom) * scale

    if geometry.text_align == "left":
        anchor_x = float(margin_left)
    elif geometry.text_align == "right":
        anchor_x = float(play_res_x - margin_right)
    else:
        anchor_x = (margin_left + play_res_x - margin_right) / 2.0

    if geometry.vertical == "top":
        anchor_y = edge_margin
    elif geometry.vertical == "bottom":
        anchor_y = play_res_y - edge_margin
    else:
        anchor_y = play_res_y / 2.0 + geometry.vertical_offset * scale

    animation = str(style.get("entranceAnimation") or "none")
    duration_ms = max(0, int(round(to_number(style.get("animationDuration"), 0.25) * 1000)))
    travel = _ENTRANCE_TRAVEL.get(animation, 0.0) * scale if duration_ms else 0.0
    # ASS margins cannot be negative and are ignored for middle alignments, so
    # those cases (and any animation that moves the block) fall back to \pos.
    needs_pos = bool(travel) or edge_margin < 0 or bool(geometry.vertical == "center" and geometry.vertical_offset)
    margin_v = max(0, int(round(edge_margin)))

    # ── Line-level tags shared by every event of this cue ──────────────────
    shadow_tags = ""
    base_blur = 0.0
    if style.get("shadowEnabled"):
        shadow_tags = (
            f"\\xshad{_num(to_number(style.get('shadowOffsetX'), 0) * scale)}"
            f"\\yshad{_num(to_number(style.get('shadowOffsetY'), 0) * scale)}"
        )
        base_blur = max(0.0, to_number(style.get("shadowBlur"), 0) * scale / 2.0)
        if base_blur:
            shadow_tags += f"\\blur{_num(base_blur)}"

    def entrance_tags(segment_ms: int) -> str:
        if animation == "none" or duration_ms <= 0:
            return ""
        span = min(duration_ms, segment_ms) if segment_ms > 0 else duration_ms
        if span <= 0:
            return ""
        tags = f"\\fad({span},0)"
        if travel:
            tags += (
                f"\\move({_num(anchor_x)},{_num(anchor_y + travel)},"
                f"{_num(anchor_x)},{_num(anchor_y)},0,{span})"
            )
        elif animation in _ENTRANCE_ZOOM:
            start_scale = _num(_ENTRANCE_ZOOM[animation])
            tags += f"\\fscx{start_scale}\\fscy{start_scale}\\t(0,{span},\\fscx100\\fscy100)"
        return tags

    def line_prefix(first: bool, segment_ms: int, shadow: bool = True) -> str:
        tags = ""
        entrance = entrance_tags(segment_ms) if first else ""
        if needs_pos and "\\move" not in entrance:
            tags += f"\\pos({_num(anchor_x)},{_num(anchor_y)})"
        tags += entrance
        # The drop shadow belongs to the glyphs; blurring it on the background
        # panel would soften the panel's own edges.
        if shadow:
            tags += shadow_tags
        return "{" + tags + "}" if tags else ""

    # ── Text building ─────────────────────────────────────────────────────
    letter_spacing = to_number(style.get("letterSpacing"), 0) * scale
    word_spacing = to_number(style.get("wordSpacing"), 0) * scale
    if word_spacing:
        # ASS has no word-spacing; widen just the space characters instead.
        separator = f"{{\\fsp{_num(letter_spacing + word_spacing)}}} {{\\fsp{_num(letter_spacing)}}}"
    else:
        separator = " "

    line_spacing = to_number(style.get("lineSpacing"), 1.3)
    leading = font_size * line_spacing / _ASS_LINE_METRIC_RATIO
    # A zero-width glyph taller than the text stretches the line box, which is
    # the only lever libass gives for line-height. It cannot tighten lines.
    spacer = f"{{\\fscx0\\fs{_num(leading)}}}\\h{{\\fscx100\\fs{font_size}}}" if leading > font_size else ""

    gradient = str(style.get("colorMode") or "single") == "gradient"
    vertical_gradient = str(style.get("gradientDirection") or "90deg").startswith("180")
    gradient_end = str(style.get("gradientColor") or "#A78BFA")
    text_colour = str(style.get("textColor") or "#FFFFFF")

    def token_colour(line_index: int, token_index: int, token_count: int) -> str:
        if not gradient:
            return primary
        if vertical_gradient:
            ratio = line_index / max(1, len(lines) - 1)
        else:
            ratio = token_index / max(1, token_count - 1)
        return hex_rgba_to_ass(_mix_hex(text_colour, gradient_end, ratio), opacity)

    def render_token(token: Dict[str, Any], colour: str, active: bool) -> str:
        text = str(token["text"])
        if uppercase:
            text = text.upper()
        text = escape_ass_text(text)

        tags: List[str] = []
        resets: List[str] = []
        fill = highlight_colour if active else colour
        if fill != primary:
            tags.append(f"\\1c{fill}")
            resets.append(f"\\1c{primary}")
        if active:
            if style.get("highlightBold") and not bold_by_default:
                tags.append("\\b1")
                resets.append("\\b0")
            scale_pct = clamp(to_number(style.get("highlightScale"), 1), 0.1, 3.0) * 100
            if abs(scale_pct - 100) > 0.5:
                tags.append(f"\\fscx{_num(scale_pct)}\\fscy{_num(scale_pct)}")
                resets.append("\\fscx100\\fscy100")
            highlight_animation = str(style.get("highlightAnimation") or "none")
            if highlight_animation == "glow":
                tags.append(f"\\3c{highlight_colour}\\blur{_num(max(2.0, 3.0 * scale))}")
                resets.append(f"\\3c{outline_colour}\\blur{_num(base_blur)}")
            elif highlight_animation == "underline":
                tags.append("\\u1")
                resets.append(f"\\u{1 if underline_by_default else 0}")
        if not tags:
            return text
        return "{" + "".join(tags) + "}" + text + "{" + "".join(resets) + "}"

    def render(active_index: Optional[int]) -> str:
        parts: List[str] = []
        token_index = 0
        for line_index, line in enumerate(lines):
            if line_index:
                parts.append("\\N" + spacer)
            for column, token in enumerate(line):
                if column:
                    parts.append(separator)
                parts.append(
                    render_token(token, token_colour(line_index, token_index, len(tokens)), token_index == active_index)
                )
                token_index += 1
        return "".join(parts)

    def dialogue(layer: int, start: float, end: float, name: str, body: str) -> str:
        return (
            f"Dialogue: {layer},{format_ass_time(start)},{format_ass_time(end)},{name},,"
            f"{margin_left:04d},{margin_right:04d},{margin_v:04d},,{body}"
        )

    segments = _highlight_segments(subtitle, tokens, style)
    cue_start = segments[0][0]
    cue_end = segments[-1][1]
    events: List[str] = []

    if box_style:
        # The panel spans the whole cue and ignores the per-word scale, exactly
        # like the CSS background: a transform on a word does not resize the box.
        panel_ms = int(round((cue_end - cue_start) * 1000))
        events.append(
            dialogue(0, cue_start, cue_end, box_style, line_prefix(True, panel_ms, shadow=False) + render(None))
        )

    for index, (start, end, active_index) in enumerate(segments):
        segment_ms = int(round((end - start) * 1000))
        events.append(dialogue(1, start, end, text_style, line_prefix(index == 0, segment_ms) + render(active_index)))

    return events


def generate_ass_content(
    subtitles: List[Dict[str, Any]], style: Dict[str, Any], width: int = 1920, height: int = 1080
) -> str:
    """
    Render the resolved subtitle styles as an ASS script.

    Pixel values in the style are authored against a frame REFERENCE_HEIGHT tall
    and scaled here to the real video size — the preview applies the very same
    factor, so a 24px font, a 30px bottom offset or a 12px padding cover the same
    fraction of the frame in the editor and in the burned file.
    """
    play_res_x = int(width) if width and width > 0 else 1920
    play_res_y = int(height) if height and height > 0 else 1080
    scale = play_res_y / REFERENCE_HEIGHT
    frame_width = play_res_x / scale

    base_style = resolve_style(style)
    style_cache: Dict[str, str] = {}
    style_lines: List[str] = []
    events: List[str] = []

    for subtitle in subtitles:
        cue_style = resolve_cue_style(subtitle, base_style)
        geometry = resolve_geometry(cue_style, frame_width)
        text_style = _register_style(
            style_cache, style_lines,
            generate_ass_style_body(cue_style, scale, geometry, box=False),
            "Text",
        )
        box_style = None
        if _background_enabled(cue_style):
            box_style = _register_style(
                style_cache, style_lines,
                generate_ass_style_body(cue_style, scale, geometry, box=True),
                "Box",
            )
        events.extend(
            _cue_events(subtitle, cue_style, geometry, scale, play_res_x, play_res_y, text_style, box_style)
        )

    report_style_support(ASS_MAPPED_STYLE_KEYS, style)

    ass = [
        "[Script Info]",
        "; Script generated by SubGen",
        "ScriptType: v4.00+",
        f"PlayResX: {play_res_x}",
        f"PlayResY: {play_res_y}",
        "WrapStyle: 0",
        "ScaledBorderAndShadow: yes",
        "YCbCr Matrix: TV.709",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, "
        "Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    ]
    ass.extend(style_lines)
    ass.extend([
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ])
    ass.extend(events)
    return "\n".join(ass)


# ---------------------------------------------------------------------------
# Pillow-based subtitle rendering fallback
# ---------------------------------------------------------------------------

PILLOW_MAPPED_STYLE_KEYS = frozenset({
    "fontFamily", "fontSize", "fontWeight", "uppercase", "lineSpacing",
    "maxCharsPerLine", "maxLines", "textColor", "textOpacity",
    "outlineEnabled", "outlineColor", "outlineThickness",
    "shadowEnabled", "shadowColor", "shadowOffsetX", "shadowOffsetY", "shadowBlur",
    "backgroundStyle", "backColor", "backgroundOpacity", "paddingX", "paddingY", "borderRadius",
    "position", "alignment", "horizontalOffset", "verticalOffset", "bottomOffset",
    "safeMargin", "maxWidth",
})


def _load_pillow_font(style: Dict[str, Any], size: int):
    from PIL import ImageFont

    family = str(style.get("fontFamily") or "Arial")
    bold = _is_bold(style)
    italic = bool(style.get("italic"))
    suffix = " Bold Italic" if bold and italic else " Bold" if bold else " Italic" if italic else ""

    candidates = [
        f"/System/Library/Fonts/Supplemental/{family}{suffix}.ttf",
        f"/System/Library/Fonts/Supplemental/{family}.ttf",
        f"/System/Library/Fonts/{family}.ttf",
        f"/Library/Fonts/{family}.ttf",
        os.path.expanduser(f"~/Library/Fonts/{family}.ttf"),
        "/System/Library/Fonts/Helvetica.ttc",
        "/System/Library/Fonts/SFNSText.ttf",
    ]
    for path in candidates:
        if path and os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                continue
    try:
        return ImageFont.truetype(family, size)
    except Exception:
        return ImageFont.load_default()


def _render_subtitle_overlay(
    text: str,
    width: int,
    height: int,
    style: Dict[str, Any]
) -> bytes:
    """
    Draw one cue as an RGBA frame, for FFmpeg builds without libass.

    Shares the resolved style, the line breaking and the geometry with the ASS
    path, so the static look matches the preview. Being a single still per cue,
    this path cannot animate: the active-word highlight and the entrance
    animation are the two things it drops relative to the preview.
    """
    from PIL import Image, ImageDraw, ImageFilter

    style = resolve_style(style)
    img = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    scale = height / REFERENCE_HEIGHT
    frame_width = width / scale
    geometry = resolve_geometry(style, frame_width)

    font_size = max(1, int(round(to_number(style.get("fontSize"), 24) * scale)))
    font = _load_pillow_font(style, font_size)

    tokens = subtitle_tokens({"text": text})
    wrapped = wrap_tokens(tokens, style)
    if not wrapped:
        return img.tobytes("raw", "RGBA")

    uppercase = bool(style.get("uppercase"))
    lines = [" ".join(token["text"] for token in line) for line in wrapped]
    if uppercase:
        lines = [line.upper() for line in lines]

    opacity = clamp(to_number(style.get("textOpacity"), 1), 0.0, 1.0)
    alpha = int(round(opacity * 255))
    text_rgb = _parse_hex_color(str(style.get("textColor") or "#FFFFFF"))
    outline_rgb = _parse_hex_color(str(style.get("outlineColor") or "#000000"))
    outline_thickness = (
        int(round(to_number(style.get("outlineThickness"), 2) * scale))
        if style.get("outlineEnabled", True) is not False else 0
    )

    line_widths = [draw.textlength(line, font=font) for line in lines]
    line_height = font_size * to_number(style.get("lineSpacing"), 1.3)
    block_width = max(line_widths) if line_widths else 0.0
    block_height = line_height * len(lines)

    margin_left = geometry.margin_left * scale
    margin_right = geometry.margin_right * scale
    band_left = margin_left
    band_right = width - margin_right

    if geometry.text_align == "left":
        block_x = band_left
    elif geometry.text_align == "right":
        block_x = band_right - block_width
    else:
        block_x = (band_left + band_right - block_width) / 2

    if geometry.vertical == "top":
        block_y = geometry.margin_top * scale
    elif geometry.vertical == "bottom":
        block_y = height - geometry.margin_bottom * scale - block_height
    else:
        block_y = (height - block_height) / 2 + geometry.vertical_offset * scale

    if _background_enabled(style):
        pad_x = to_number(style.get("paddingX"), 12) * scale
        pad_y = to_number(style.get("paddingY"), 6) * scale
        radius = to_number(style.get("borderRadius"), 6) * scale
        if str(style.get("backgroundStyle")) == "capsule":
            radius = (block_height + 2 * pad_y) / 2
        back_rgb = _parse_hex_color(str(style.get("backColor") or "#000000"))
        back_alpha = int(round(clamp(to_number(style.get("backgroundOpacity"), 0.5), 0.0, 1.0) * opacity * 255))
        draw.rounded_rectangle(
            (block_x - pad_x, block_y - pad_y, block_x + block_width + pad_x, block_y + block_height + pad_y),
            radius=max(0, int(round(radius))),
            fill=(*back_rgb, back_alpha),
        )

    if style.get("shadowEnabled"):
        shadow_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        shadow_draw = ImageDraw.Draw(shadow_layer)
        shadow_rgb = _parse_hex_color(str(style.get("shadowColor") or "#000000"))
        offset_x = to_number(style.get("shadowOffsetX"), 0) * scale
        offset_y = to_number(style.get("shadowOffsetY"), 0) * scale
        for index, line in enumerate(lines):
            x = _line_x(block_x, block_width, line_widths[index], geometry.text_align)
            shadow_draw.text((x + offset_x, block_y + index * line_height + offset_y), line,
                             font=font, fill=(*shadow_rgb, alpha))
        blur = to_number(style.get("shadowBlur"), 0) * scale / 2.0
        if blur > 0:
            shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(blur))
        img.alpha_composite(shadow_layer)
        draw = ImageDraw.Draw(img)

    for index, line in enumerate(lines):
        x = _line_x(block_x, block_width, line_widths[index], geometry.text_align)
        y = block_y + index * line_height
        if outline_thickness > 0:
            draw.text((x, y), line, font=font, fill=(*text_rgb, alpha),
                      stroke_width=outline_thickness, stroke_fill=(*outline_rgb, alpha))
        else:
            draw.text((x, y), line, font=font, fill=(*text_rgb, alpha))

    report_style_support(PILLOW_MAPPED_STYLE_KEYS, style)
    return img.tobytes("raw", "RGBA")


def _line_x(block_x: float, block_width: float, line_width: float, align: str) -> float:
    if align == "left":
        return block_x
    if align == "right":
        return block_x + block_width - line_width
    return block_x + (block_width - line_width) / 2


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

    base_style = resolve_style(style)
    overlay_cache = {}
    blank_frame = bytes(width * height * 4)

    def cache_key(sub):
        return (sub["text"], json.dumps(resolve_cue_style(sub, base_style), sort_keys=True))

    for sub in sorted_subs:
        key = cache_key(sub)
        if key not in overlay_cache:
            overlay_cache[key] = _render_subtitle_overlay(
                sub["text"], width, height, resolve_cue_style(sub, base_style)
            )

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

            frame_data = overlay_cache[cache_key(active_sub)] if active_sub else blank_frame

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
