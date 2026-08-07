"""
The consistency test, automated.

Doing it by hand — change one control, look at the preview, burn the video,
compare — is one pass per property and has to be repeated whenever the ASS
writer changes. This walks every property in the shared schema instead: each one
is nudged away from its default and the generated ASS must change. A property
that leaves the output untouched is one the burned video will ignore, which is
exactly the class of bug this suite exists to catch.

    cd backend && .venv/bin/python -m pytest tests -q
    cd backend && .venv/bin/python tests/test_style_parity.py   # no pytest needed
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.burn import ASS_MAPPED_STYLE_KEYS, generate_ass_content  # noqa: E402
from app.subtitle_style import (  # noqa: E402
    BURN_SUPPORT,
    DEFAULT_STYLE,
    STYLE_KEYS,
    resolve_geometry,
    resolve_style,
    wrap_tokens,
)

WIDTH, HEIGHT = 1920, 1080

WORDS = "the quick brown fox jumps over the lazy dog again".split()
CUE = {
    "id": 1,
    "start": 0.0,
    "end": 3.0,
    "text": " ".join(WORDS),
    "words": [{"text": word, "start": i * 0.3, "end": i * 0.3 + 0.28} for i, word in enumerate(WORDS)],
}

# A value per property that differs visibly from the default.
PROBES = {
    "fontFamily": "Courier New",
    "fontSize": 61,
    "fontWeight": "300",
    "italic": True,
    "underline": True,
    "uppercase": True,
    "letterSpacing": 7,
    "wordSpacing": 11,
    "lineSpacing": 2.4,
    "maxCharsPerLine": 14,
    "maxLines": 4,
    "colorMode": "gradient",
    "textColor": "#12EF34",
    "textOpacity": 0.42,
    "gradientColor": "#FF0088",
    "gradientDirection": "180deg",
    "highlightEnabled": False,
    "highlightColor": "#00CCFF",
    "highlightBackground": "#883300",
    "highlightScale": 1.45,
    "highlightBold": False,
    "highlightAnimation": "glow",
    "outlineEnabled": False,
    "outlineColor": "#FF2200",
    "outlineThickness": 7.5,
    "shadowEnabled": True,
    "shadowColor": "#0022FF",
    "shadowOffsetX": -13,
    "shadowOffsetY": 17,
    "shadowBlur": 21,
    "backgroundStyle": "rounded",
    "backColor": "#334455",
    "backgroundOpacity": 0.93,
    "paddingX": 41,
    "paddingY": 29,
    "borderRadius": 33,
    "position": "top-left",
    "alignment": "right",
    "horizontalOffset": -77,
    "verticalOffset": 88,
    "bottomOffset": 145,
    "safeMargin": 96,
    "maxWidth": 41,
    "entranceAnimation": "slideUp",
    "animationDuration": 1.2,
}

# Some properties only do anything in a context, in the preview just as much as
# in the export: a shadow colour with the shadow switched off is invisible in
# both. Those get the context they need before being probed.
PROBE_CONTEXT = {
    "shadowColor": {"shadowEnabled": True},
    "shadowOffsetX": {"shadowEnabled": True},
    "shadowOffsetY": {"shadowEnabled": True},
    "shadowBlur": {"shadowEnabled": True},
    "gradientColor": {"colorMode": "gradient"},
    "gradientDirection": {"colorMode": "gradient", "maxCharsPerLine": 12},
    "backColor": {"backgroundStyle": "solid"},
    "backgroundOpacity": {"backgroundStyle": "solid"},
    "paddingX": {"backgroundStyle": "solid"},
    "paddingY": {"backgroundStyle": "solid"},
    "borderRadius": {"backgroundStyle": "solid"},
    "highlightBold": {"fontWeight": "400"},
    "highlightColor": {"highlightEnabled": True},
    "highlightScale": {"highlightEnabled": True},
    "highlightAnimation": {"highlightEnabled": True},
    "maxLines": {"maxCharsPerLine": 10},
}

# Properties the ASS writer knowingly cannot reproduce. Each one must carry a
# note in the schema explaining why, so nothing is dropped without a reason.
UNRENDERED = {"highlightBackground", "borderRadius"}


def _ass(**overrides):
    return generate_ass_content([CUE], {**DEFAULT_STYLE, **overrides}, WIDTH, HEIGHT)


def test_every_property_is_probed():
    """A new property in the schema must get a probe here, or it goes untested."""
    missing = set(STYLE_KEYS) - set(PROBES)
    assert not missing, f"add a probe value for: {sorted(missing)}"
    stale = set(PROBES) - set(STYLE_KEYS)
    assert not stale, f"probe values for properties no longer in the schema: {sorted(stale)}"


def test_every_property_changes_the_burned_output():
    """The heart of it: change one control, the exported subtitles change."""
    inert = []
    for key, value in PROBES.items():
        if key in UNRENDERED:
            continue
        base = PROBE_CONTEXT.get(key, {})
        if _ass(**base, **{key: value}) == _ass(**base):
            inert.append(key)
    assert not inert, f"these properties never reach the ASS output: {inert}"


def test_unrendered_properties_are_documented():
    """Nothing is ignored silently — every gap is declared in the schema."""
    for key in UNRENDERED:
        assert key not in ASS_MAPPED_STYLE_KEYS, f"{key} is mapped now; drop it from UNRENDERED"
        assert key in BURN_SUPPORT, f"{key} is not rendered but the schema does not say why"
    for key in STYLE_KEYS:
        if key not in ASS_MAPPED_STYLE_KEYS:
            assert key in UNRENDERED, f"{key} silently has no ASS mapping"


def test_per_cue_overrides_reach_the_output():
    """A locally customised cue must not inherit the global look."""
    cue = {**CUE, "styleOverrides": {"textColor": "#FF00FF", "fontSize": 55}}
    content = generate_ass_content([cue], DEFAULT_STYLE, WIDTH, HEIGHT)
    assert "&H00FF00FF" in content
    assert content != _ass()


def test_frontend_resolved_style_wins_over_stale_overrides():
    """The merged style the frontend computed is what gets burned."""
    cue = {**CUE, "styleOverrides": {"textColor": "#111111"}, "resolvedStyle": {"textColor": "#ABCDEF"}}
    content = generate_ass_content([cue], DEFAULT_STYLE, WIDTH, HEIGHT)
    assert "&H00EFCDAB" in content
    assert "&H00111111" not in content


def test_vertical_offset_moves_the_cue_in_every_position():
    """The reported bug: the offset was dropped on the way to the ASS file."""
    for position in ("top-center", "center", "bottom-center"):
        neutral = _ass(position=position, verticalOffset=0)
        shifted = _ass(position=position, verticalOffset=64)
        assert neutral != shifted, f"verticalOffset ignored for position={position}"


def test_vertical_offset_direction_matches_the_preview():
    """Positive offset moves the cue down, as `bottom: offset - v` does in CSS."""
    at_rest = resolve_geometry(resolve_style({"position": "bottom-center"}), 1280)
    pushed_down = resolve_geometry(resolve_style({"position": "bottom-center", "verticalOffset": 25}), 1280)
    assert pushed_down.margin_bottom < at_rest.margin_bottom

    top_rest = resolve_geometry(resolve_style({"position": "top-center"}), 1280)
    top_pushed = resolve_geometry(resolve_style({"position": "top-center", "verticalOffset": 25}), 1280)
    assert top_pushed.margin_top > top_rest.margin_top


def test_horizontal_offset_shifts_both_margins():
    geometry = resolve_geometry(resolve_style({"horizontalOffset": 40}), 1280)
    centred = resolve_geometry(resolve_style({}), 1280)
    assert geometry.margin_left == centred.margin_left + 40
    assert geometry.margin_right == centred.margin_right - 40


def test_pixel_values_scale_with_the_frame():
    """A style pixel covers the same slice of the frame at any resolution."""
    small = generate_ass_content([CUE], DEFAULT_STYLE, 1280, 720)
    large = generate_ass_content([CUE], DEFAULT_STYLE, 2560, 1440)
    assert "Inter,24," in small
    assert "Inter,48," in large


def test_wrapping_respects_max_lines_without_dropping_words():
    tokens = [{"text": word} for word in WORDS]
    lines = wrap_tokens(tokens, resolve_style({"maxCharsPerLine": 8, "maxLines": 2}))
    assert len(lines) <= 2
    assert [token["text"] for line in lines for token in line] == WORDS


def test_active_word_highlight_does_not_bleed_forward():
    """
    A karaoke sweep leaves every spoken word highlighted; the preview highlights
    one word at a time, so the export emits one event per word instead.
    """
    content = _ass()
    highlight = "&H00" + "4AD5FF"  # #FFD54A as ASS BGR
    for line in content.splitlines():
        if line.startswith("Dialogue:"):
            assert line.count(f"\\1c{highlight}") <= 1


def test_cue_is_covered_by_events_without_gaps():
    """Segment boundaries must tile the cue or the subtitle blinks."""
    from app.burn import _highlight_segments
    from app.subtitle_style import subtitle_tokens

    style = resolve_style({})
    segments = _highlight_segments(CUE, subtitle_tokens(CUE), style)
    assert segments[0][0] == CUE["start"]
    assert abs(segments[-1][1] - CUE["end"]) < 1e-6
    for (_, end), (start, _) in zip(
        [(s, e) for s, e, _ in segments[:-1]], [(s, e) for s, e, _ in segments[1:]]
    ):
        assert abs(end - start) < 1e-6, "hole between subtitle events"


def test_background_panel_keeps_the_text_outline():
    """
    BorderStyle 3 hands the outline colour to the box, so the panel is drawn as
    its own layered event and the glyphs keep their real outline.
    """
    content = _ass(backgroundStyle="rounded")
    styles = [line for line in content.splitlines() if line.startswith("Style:")]
    assert any(",3," in line.replace(" ", "") for line in styles), "no opaque-box style emitted"
    assert any(line.startswith("Dialogue: 0,") for line in content.splitlines()), "panel not on its own layer"
    assert any(line.startswith("Dialogue: 1,") for line in content.splitlines()), "text not layered above panel"


if __name__ == "__main__":
    failures = 0
    for name, function in sorted(globals().items()):
        if not name.startswith("test_") or not callable(function):
            continue
        try:
            function()
            print(f"  ok   {name}")
        except AssertionError as error:
            failures += 1
            print(f"  FAIL {name}: {error}")
    print("\nall good" if not failures else f"\n{failures} failing")
    sys.exit(1 if failures else 0)
