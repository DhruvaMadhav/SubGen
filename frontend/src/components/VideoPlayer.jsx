import React, { useRef, useEffect } from "react";
import { Play, Pause, Volume2 } from "lucide-react";

export default function VideoPlayer({ 
  fileUrl, 
  isVideo, 
  currentTime, 
  setCurrentTime, 
  subtitles, 
  styleConfig 
}) {
  const videoRef = useRef(null);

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

  // Find active subtitle
  const activeSubtitle = subtitles.find(
    (sub) => currentTime >= sub.start && currentTime <= sub.end
  );

  // Helper: Hex color to RGB string
  const hexToRgb = (hex) => {
    const clean = (hex || "#000000").replace("#", "");
    const r = parseInt(clean.substring(0, 2), 16) || 0;
    const g = parseInt(clean.substring(2, 4), 16) || 0;
    const b = parseInt(clean.substring(4, 6), 16) || 0;
    return `${r}, ${g}, ${b}`;
  };

  // Helper: CSS text-shadow generator for outline and shadow
  const generateTextShadow = (color, thickness, shadowDepth) => {
    const t = parseFloat(thickness || 0);
    const s = parseFloat(shadowDepth || 0);
    const shadows = [];
    
    if (t > 0) {
      // 8-directional stroke
      shadows.push(
        `${t}px ${t}px 0 ${color}`,
        `-${t}px -${t}px 0 ${color}`,
        `${t}px -${t}px 0 ${color}`,
        `-${t}px ${t}px 0 ${color}`,
        `${t}px 0px 0 ${color}`,
        `-${t}px 0px 0 ${color}`,
        `0px ${t}px 0 ${color}`,
        `0px -${t}px 0 ${color}`
      );
    }
    
    if (s > 0) {
      shadows.push(`${s}px ${s}px ${s + 1}px rgba(0, 0, 0, 0.75)`);
    }
    
    return shadows.length > 0 ? shadows.join(", ") : "none";
  };

  // Style objects for overlay
  const overlayWrapperStyle = {
    position: "absolute",
    bottom: `${styleConfig.bottomOffset || 20}px`,
    left: `${styleConfig.safeMargin || 15}px`,
    right: `${styleConfig.safeMargin || 15}px`,
    display: "flex",
    justifyContent: 
      styleConfig.alignment === "left" 
        ? "flex-start" 
        : styleConfig.alignment === "right" 
          ? "flex-end" 
          : "center",
    pointerEvents: "none",
    zIndex: 10
  };

  const subtitleElementStyle = {
    display: "inline-block",
    textAlign: styleConfig.alignment || "center",
    fontFamily: styleConfig.fontFamily || "Arial",
    fontSize: `${styleConfig.fontSize || 20}px`,
    fontWeight: styleConfig.fontWeight || "normal",
    color: styleConfig.textColor || "#FFFFFF",
    lineHeight: styleConfig.lineSpacing || 1.3,
    backgroundColor: styleConfig.backgroundBox 
      ? `rgba(${hexToRgb(styleConfig.backColor)}, ${styleConfig.backgroundOpacity || 0.5})`
      : "transparent",
    padding: styleConfig.backgroundBox ? "6px 12px" : "0px",
    borderRadius: styleConfig.backgroundBox ? `${styleConfig.borderRadius || 4}px` : "0px",
    textShadow: !styleConfig.backgroundBox
      ? generateTextShadow(styleConfig.outlineColor || "#000000", styleConfig.outlineThickness || 2, styleConfig.shadow || 0)
      : "none",
    maxWidth: "85%",
    wordWrap: "break-word",
    whiteSpace: "pre-wrap",
    transition: "all 0.1s ease"
  };

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", background: "#000", borderRadius: "var(--radius-md)", overflow: "hidden" }}>
      {isVideo ? (
        <video
          ref={videoRef}
          src={fileUrl}
          onTimeUpdate={handleTimeUpdate}
          controls
          style={{ width: "100%", height: "100%", objectFit: "contain", maxHeight: "calc(100vh - 240px)" }}
        />
      ) : (
        <div style={{ width: "100%", height: "300px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "linear-gradient(180deg, #121216 0%, #08080A 100%)", position: "relative" }}>
          <audio
            ref={videoRef}
            src={fileUrl}
            onTimeUpdate={handleTimeUpdate}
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

      {/* Render the Overlay subtitle in browser */}
      {activeSubtitle && (
        <div style={overlayWrapperStyle}>
          <span style={subtitleElementStyle}>
            {activeSubtitle.text}
          </span>
        </div>
      )}
    </div>
  );
}
