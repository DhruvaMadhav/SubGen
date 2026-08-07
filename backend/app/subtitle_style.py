"""
The one subtitle style object, backend side.

Loads `shared/subtitle-style.json` — the same file the React preview imports —
so the frontend and the burn-in pipeline never drift apart on property names,
defaults or geometry. Everything that renders a subtitle resolves through
`resolve_style()` / `resolve_cue_style()`; nothing builds a style dict by hand.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence

_SCHEMA_ENV = "SUBGEN_STYLE_SCHEMA"
_SCHEMA_PATH = Path(__file__).resolve().parents[2] / "shared" / "subtitle-style.json"


def _load_schema() -> Dict[str, Any]:
    path = Path(os.environ.get(_SCHEMA_ENV) or _SCHEMA_PATH)
    try:
        with open(path, "r", encoding="utf-8") as handle:
            return json.load(handle)
    except FileNotFoundError as exc:
        raise RuntimeError(
            f"Subtitle style schema not found at {path}. It is shared with the frontend; "
            f"set {_SCHEMA_ENV} if the backend is deployed on its own."
        ) from exc


_SCHEMA = _load_schema()

DEFAULT_STYLE: Dict[str, Any] = dict(_SCHEMA["defaults"])
STYLE_KEYS = tuple(DEFAULT_STYLE)
REFERENCE_HEIGHT = float(_SCHEMA["referenceHeight"])
BURN_SUPPORT: Dict[str, str] = dict(_SCHEMA.get("burnSupport", {}))


# ---------------------------------------------------------------------------
# Resolution
# ---------------------------------------------------------------------------

def resolve_style(*layers: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Merge style layers over the schema defaults, lowest priority first."""
    resolved = dict(DEFAULT_STYLE)
    for layer in layers:
        if not layer:
            continue
        resolved.update({key: value for key, value in layer.items() if value is not None})
    return resolved


def resolve_cue_style(subtitle: Dict[str, Any], global_style: Dict[str, Any]) -> Dict[str, Any]:
    """
    Final computed style for one cue.

    The frontend already sends the merged global+override result as
    `resolvedStyle`; older payloads that only carry `styleOverrides` are merged
    here so both produce the same dict.
    """
    pre_resolved = subtitle.get("resolvedStyle")
    if isinstance(pre_resolved, dict) and pre_resolved:
        return resolve_style(global_style, pre_resolved)
    return resolve_style(global_style, subtitle.get("styleOverrides"))


def to_number(value: Any, fallback: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return fallback
    return number if number == number and abs(number) != float("inf") else fallback


def clamp(value: float, minimum: float, maximum: float) -> float:
    return min(maximum, max(minimum, value))


# ---------------------------------------------------------------------------
# Reporting — an unmapped property must never disappear silently
# ---------------------------------------------------------------------------

_reported: set = set()


def _report_once(message: str) -> None:
    if message not in _reported:
        _reported.add(message)
        print(message, file=sys.stderr)


def report_style_support(mapped_keys: Iterable[str], style: Optional[Dict[str, Any]] = None) -> List[str]:
    """
    Compare the properties a renderer actually consumed against the schema and
    the incoming payload, and say something about anything it did not.

    Returns the messages (also printed once per process) so tests can assert on
    them. Approximations are listed too, so "it exported, roughly" is never
    mistaken for "it exported exactly".
    """
    mapped = set(mapped_keys)
    messages: List[str] = []

    for key in STYLE_KEYS:
        note = BURN_SUPPORT.get(key)
        if key not in mapped:
            reason = f": {note}" if note else " and has no mapping yet"
            messages.append(f"[subtitle-style] '{key}' is not rendered during burn-in{reason}")
        elif note:
            messages.append(f"[subtitle-style] '{key}' is approximated: {note}")

    for key in style or {}:
        if key not in DEFAULT_STYLE:
            messages.append(
                f"[subtitle-style] '{key}' is not in shared/subtitle-style.json; "
                "add it there so the preview and the export stay in sync"
            )

    for message in messages:
        _report_once(message)
    return messages


# ---------------------------------------------------------------------------
# Layout — mirrored by resolveGeometry()/wrapTokens() in frontend/src/subtitleStyle.js
# ---------------------------------------------------------------------------

def subtitle_tokens(subtitle: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Split a cue into layout tokens, keeping word timings when present."""
    words = subtitle.get("words")
    if words:
        return [
            {
                "text": str(word.get("text", "")),
                "start": to_number(word.get("start"), 0.0),
                "end": to_number(word.get("end"), 0.0),
            }
            for word in words
        ]
    return [{"text": part} for part in str(subtitle.get("text", "")).split() if part]


def _greedy_wrap(tokens: Sequence[Dict[str, Any]], max_chars: int) -> List[List[Dict[str, Any]]]:
    lines: List[List[Dict[str, Any]]] = []
    current: List[Dict[str, Any]] = []
    length = 0
    for token in tokens:
        width = len(token["text"])
        if current and length + 1 + width > max_chars:
            lines.append(current)
            current = []
            length = 0
        current.append(token)
        length += (1 if len(current) > 1 else 0) + width
    if current:
        lines.append(current)
    return lines


def wrap_tokens(tokens: Sequence[Dict[str, Any]], style: Dict[str, Any]) -> List[List[Dict[str, Any]]]:
    """
    Character-based line breaking, identical to the browser's. Relaxes the limit
    until the cue fits inside `maxLines` rather than dropping any text.
    """
    if not tokens:
        return []
    max_chars = max(1, int(round(to_number(style.get("maxCharsPerLine"), 36))))
    max_lines = max(1, int(round(to_number(style.get("maxLines"), 2))))
    total = sum(len(token["text"]) + 1 for token in tokens) - 1

    limit = max_chars
    lines = _greedy_wrap(tokens, limit)
    while len(lines) > max_lines and limit < total:
        limit = int(limit * 1.15) + 1
        lines = _greedy_wrap(tokens, limit)
    return lines


class Geometry:
    """Placement of the subtitle block inside the reference frame, in reference pixels."""

    __slots__ = (
        "vertical", "block_align", "text_align",
        "margin_left", "margin_right", "margin_top", "margin_bottom", "vertical_offset",
    )

    def __init__(self, **fields: Any) -> None:
        for name, value in fields.items():
            setattr(self, name, value)


def resolve_geometry(style: Dict[str, Any], frame_width: float) -> Geometry:
    position = str(style.get("position") or "bottom-center")
    vertical_raw, _, horizontal_raw = position.partition("-")
    vertical = vertical_raw if vertical_raw in ("top", "center", "bottom") else "bottom"
    block_align = horizontal_raw if horizontal_raw in ("left", "center", "right") else "center"
    alignment = str(style.get("alignment") or "center")
    text_align = alignment if alignment in ("left", "center", "right") else block_align

    safe_margin = to_number(style.get("safeMargin"), 20)
    band = max(1.0, frame_width - 2 * safe_margin)
    content = band * (clamp(to_number(style.get("maxWidth"), 85), 1, 100) / 100.0)
    slack = max(0.0, band - content)

    left_slack = 0.0 if block_align == "left" else (slack if block_align == "right" else slack / 2)
    right_slack = 0.0 if block_align == "right" else (slack if block_align == "left" else slack / 2)

    horizontal_offset = to_number(style.get("horizontalOffset"), 0)
    margin_left = max(0.0, safe_margin + left_slack + horizontal_offset)
    margin_right = max(0.0, safe_margin + right_slack - horizontal_offset)

    vertical_offset = to_number(style.get("verticalOffset"), 0)
    margin_top = safe_margin + vertical_offset if vertical == "top" else 0.0
    margin_bottom = to_number(style.get("bottomOffset"), 30) - vertical_offset if vertical == "bottom" else 0.0

    return Geometry(
        vertical=vertical,
        block_align=block_align,
        text_align=text_align,
        margin_left=margin_left,
        margin_right=margin_right,
        margin_top=margin_top,
        margin_bottom=margin_bottom,
        vertical_offset=vertical_offset,
    )
