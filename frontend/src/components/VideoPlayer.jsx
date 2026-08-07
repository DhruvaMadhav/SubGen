import React, { useCallback, useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import {
  REFERENCE_HEIGHT,
  hexToRgb,
  resolveCueStyle,
  resolveGeometry,
  subtitleTokens,
  tokenColor,
  wrapTokens,
} from "../subtitleStyle";

export default function VideoPlayer({
  fileUrl,
  isVideo,
  currentTime,
  setCurrentTime,
  subtitles,
  styleConfig: globalStyle
}) {
  const videoRef = useRef(null);
  const stageRef = useRef(null);
  const containerRef = useRef(null);
  const [frame, setFrame] = useState(null);

  // Synchronize playing states or jump requests from parent components
  useEffect(() => {
    // If currentTime changes externally (like when clicking a subtitle block),
    // jump the video playhead to that time.
    if (videoRef.current && Math.abs(videoRef.current.currentTime - currentTime) > 0.5) {
      videoRef.current.currentTime = currentTime;
    }
  }, [currentTime]);

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
    }
  };

  /**
   * Locate the picture inside the player: `object-fit: contain` letterboxes the
   * video, and subtitles have to be laid out against the picture, not the
   * element, or the preview and the burned frame disagree from the start.
   */
  const measure = useCallback(() => {
    const stage = isVideo ? videoRef.current : stageRef.current;
    const container = containerRef.current;
    if (!stage || !container) return;

    const stageRect = stage.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    let left = stageRect.left - containerRect.left;
    let top = stageRect.top - containerRect.top;
    let width = stageRect.width;
    let height = stageRect.height;

    const naturalWidth = videoRef.current?.videoWidth;
    const naturalHeight = videoRef.current?.videoHeight;
    if (isVideo && naturalWidth && naturalHeight && width > 0 && height > 0) {
      const fit = Math.min(width / naturalWidth, height / naturalHeight);
      const pictureWidth = naturalWidth * fit;
      const pictureHeight = naturalHeight * fit;
      left += (width - pictureWidth) / 2;
      top += (height - pictureHeight) / 2;
      width = pictureWidth;
      height = pictureHeight;
    }

    setFrame((previous) => {
      if (previous && Math.abs(previous.left - left) < 0.5 && Math.abs(previous.top - top) < 0.5
        && Math.abs(previous.width - width) < 0.5 && Math.abs(previous.height - height) < 0.5) {
        return previous;
      }
      return { left, top, width, height };
    });
  }, [isVideo]);

  useEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    if (containerRef.current) observer.observe(containerRef.current);
    if (videoRef.current) observer.observe(videoRef.current);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure, fileUrl]);

  const activeSubtitle = subtitles.find(
    (sub) => currentTime >= sub.start && currentTime <= sub.end
  );
  const style = resolveCueStyle(activeSubtitle, globalStyle);

  // Style pixels are authored against a frame REFERENCE_HEIGHT tall and scaled
  // to the picture — exactly what generate_ass_content() does with PlayResY, so
  // a 24px font covers the same slice of the frame here and in the export.
  // Audio-only files have no picture to match, so they are drawn 1:1.
  const scale = isVideo && frame?.height > 0 ? frame.height / REFERENCE_HEIGHT : 1;
  const designWidth = frame ? frame.width / scale : 0;
  const designHeight = frame ? frame.height / scale : 0;
  const geometry = resolveGeometry(style, designWidth);

  const tokens = activeSubtitle ? subtitleTokens(activeSubtitle) : [];
  const lines = wrapTokens(tokens, style);

  const outlineThickness = parseFloat(style.outlineThickness) || 0;
  const textShadows = [];
  if (style.outlineEnabled !== false && outlineThickness > 0) {
    const t = outlineThickness;
    const colour = style.outlineColor || "#000000";
    textShadows.push(
      `${t}px ${t}px 0 ${colour}`, `-${t}px -${t}px 0 ${colour}`,
      `${t}px -${t}px 0 ${colour}`, `-${t}px ${t}px 0 ${colour}`,
      `${t}px 0px 0 ${colour}`, `-${t}px 0px 0 ${colour}`,
      `0px ${t}px 0 ${colour}`, `0px -${t}px 0 ${colour}`
    );
  }
  if (style.shadowEnabled) {
    textShadows.push(
      `${style.shadowOffsetX || 0}px ${style.shadowOffsetY || 0}px ${style.shadowBlur || 0}px ${style.shadowColor || "#000000"}`
    );
  }
  const baseTextShadow = textShadows.length ? textShadows.join(", ") : "none";

  const backgroundOn = String(style.backgroundStyle || "none") !== "none";
  const blockStyle = {
    position: "absolute",
    left: `${geometry.marginLeft}px`,
    right: `${geometry.marginRight}px`,
    textAlign: geometry.textAlign,
    opacity: style.textOpacity ?? 1,
    ...(geometry.vertical === "top"
      ? { top: `${geometry.marginTop}px` }
      : geometry.vertical === "bottom"
        ? { bottom: `${geometry.marginBottom}px` }
        : { top: "50%", transform: `translateY(calc(-50% + ${geometry.verticalOffset}px))` })
  };

  // Per line, because libass paints its background box one line at a time.
  const lineStyle = {
    display: "inline-block",
    fontFamily: style.fontFamily || "Arial",
    fontSize: `${style.fontSize || 24}px`,
    fontWeight: style.fontWeight || "normal",
    fontStyle: style.italic ? "italic" : "normal",
    textDecoration: style.underline ? "underline" : "none",
    textTransform: style.uppercase ? "uppercase" : "none",
    letterSpacing: `${style.letterSpacing || 0}px`,
    wordSpacing: `${style.wordSpacing || 0}px`,
    lineHeight: style.lineSpacing || 1.3,
    color: style.textColor || "#FFFFFF",
    textShadow: baseTextShadow,
    whiteSpace: "pre",
    backgroundColor: backgroundOn
      ? `rgba(${hexToRgb(style.backColor)}, ${style.backgroundOpacity ?? 0.5})`
      : "transparent",
    padding: backgroundOn ? `${style.paddingY ?? 6}px ${style.paddingX ?? 12}px` : "0px",
    borderRadius: style.backgroundStyle === "capsule" ? "999px" : `${style.borderRadius || 0}px`,
    backdropFilter: style.backgroundStyle === "glass" ? "blur(10px)" : "none"
  };

  const wordIsActive = (token) =>
    token.start !== undefined && currentTime >= token.start && currentTime <= token.end;

  let flatIndex = 0;

  return (
    <div ref={containerRef} style={{ position: "relative", width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", background: "#000", borderRadius: "var(--radius-md)", overflow: "hidden" }}>
      {isVideo ? (
        <video
          ref={videoRef}
          src={fileUrl}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={measure}
          controls
          style={{ width: "100%", height: "100%", objectFit: "contain", maxHeight: "calc(100vh - 240px)" }}
        />
      ) : (
        <div ref={stageRef} style={{ width: "100%", height: "300px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "linear-gradient(180deg, #121216 0%, #08080A 100%)", position: "relative" }}>
          <audio
            ref={videoRef}
            src={fileUrl}
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={measure}
            controls
            style={{ width: "80%", zIndex: 5 }}
          />
          <div style={{ marginTop: "24px", color: "var(--text-dim)", display: "flex", alignItems: "center", gap: "8px", fontSize: "0.875rem" }}>
            <Volume2 size={16} /> Audio Playback Mode
          </div>

          {/* Waveform Visualization Visual Effect */}
          <div style={{ display: "flex", gap: "4px", height: "40px", alignItems: "center", position: "absolute", opacity: 0.15, bottom: "24px" }}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((bar) => (
              <div
                key={bar}
                style={{
                  width: "4px",
                  height: `${Math.sin(bar) * 15 + 20}px`,
                  backgroundColor: "var(--primary)",
                  borderRadius: "2px"
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Subtitle overlay, laid out in the same reference frame the export uses */}
      {activeSubtitle && frame && lines.length > 0 && (
        <div style={{ position: "absolute", left: frame.left, top: frame.top, width: frame.width, height: frame.height, pointerEvents: "none", overflow: "hidden", zIndex: 10 }}>
          <div style={{ position: "absolute", left: 0, top: 0, width: `${designWidth}px`, height: `${designHeight}px`, transform: `scale(${scale})`, transformOrigin: "top left" }}>
            <div style={blockStyle}>
              <div
                key={activeSubtitle.id ?? activeSubtitle.start}
                style={{
                  animation: style.entranceAnimation && style.entranceAnimation !== "none"
                    ? `subtitle-${style.entranceAnimation} ${style.animationDuration || 0.25}s ease-out both`
                    : "none"
                }}
              >
                {lines.map((line, lineIndex) => (
                  <div key={lineIndex} style={{ textAlign: geometry.textAlign }}>
                    <span style={lineStyle}>
                      {line.map((token, column) => {
                        const index = flatIndex++;
                        const active = wordIsActive(token) && style.highlightEnabled !== false;
                        const fill = tokenColor(style, lineIndex, lines.length, index, tokens.length);
                        return (
                          <span
                            key={`${index}-${token.text}`}
                            style={{
                              display: "inline-block",
                              color: active ? (style.highlightColor || "#FFD54A") : fill,
                              fontWeight: active && style.highlightBold ? 800 : "inherit",
                              transform: active ? `scale(${style.highlightScale || 1})` : "scale(1)",
                              textDecoration: active && style.highlightAnimation === "underline" ? "underline" : "inherit",
                              textShadow: active && style.highlightAnimation === "glow"
                                ? `0 0 10px ${style.highlightColor || "#FFD54A"}, ${baseTextShadow}`
                                : "inherit",
                              transition: "color 80ms linear, transform 100ms ease"
                            }}
                          >
                            {column ? " " : ""}{token.text}
                          </span>
                        );
                      })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
