import React, { useRef, useEffect } from "react";
import { Trash2, Plus, Clock } from "lucide-react";

export default function Editor({ 
  subtitles, 
  setSubtitles, 
  currentTime, 
  onSeek,
  onCustomize,
  onCopyStyle,
  onPasteStyle
}) {
  const containerRef = useRef(null);

  // The subtitle object is the one shared model used by the editor, preview,
  // word highlighter, and exports. Rebuild only this cue's word timings after
  // a text or timing change—never keep a stale transcription copy around.
  const rebuildWordTimings = (text, start, end) => {
    const tokens = text.trim().match(/\S+/g) || [];
    const duration = Math.max(0, end - start);
    const interval = tokens.length ? duration / tokens.length : 0;
    return tokens.map((token, index) => ({
      text: index === 0 ? token : ` ${token}`,
      start: Number((start + interval * index).toFixed(3)),
      end: Number((index === tokens.length - 1 ? end : start + interval * (index + 1)).toFixed(3))
    }));
  };

  // Format seconds to MM:SS.cs
  const formatSeconds = (sec) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const cs = Math.floor((sec % 1) * 100);
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}.${cs.toString().padStart(2, "0")}`;
  };

  // Convert MM:SS.cs back to seconds
  const parseTimeString = (str, fallback) => {
    try {
      const parts = str.split(":");
      if (parts.length !== 2) return fallback;
      const mins = parseInt(parts[0]) || 0;
      const secParts = parts[1].split(".");
      const secs = parseInt(secParts[0]) || 0;
      const cs = parseInt(secParts[1]) || 0;
      return mins * 60 + secs + cs / 100.0;
    } catch (e) {
      return fallback;
    }
  };

  const handleTextChange = (id, newText) => {
    setSubtitles(current => current.map(sub => sub.id === id ? {
      ...sub,
      text: newText,
      words: rebuildWordTimings(newText, sub.start, sub.end),
      edited: true
    } : sub));
  };

  const handleTimeChange = (id, field, valueStr) => {
    setSubtitles(
      subtitles.map((sub) => {
        if (sub.id === id) {
          const fallback = sub[field];
          const newTime = parseTimeString(valueStr, fallback);
          const next = { ...sub, [field]: newTime };
          return { ...next, words: rebuildWordTimings(next.text, next.start, next.end) };
        }
        return sub;
      })
    );
  };

  const deleteSubtitle = (id) => {
    const updated = subtitles
      .filter((sub) => sub.id !== id)
      .map((sub, idx) => ({ ...sub, id: idx + 1 })); // Re-index
    setSubtitles(updated);
  };

  const addSubtitle = () => {
    // Insert a new subtitle at the current time
    const newSub = {
      id: subtitles.length + 1,
      start: Math.round(currentTime * 100) / 100,
      end: Math.round((currentTime + 2.5) * 100) / 100,
      text: "New subtitle segment",
      words: rebuildWordTimings("New subtitle segment", Math.round(currentTime * 100) / 100, Math.round((currentTime + 2.5) * 100) / 100),
      edited: true
    };
    
    // Sort array by start time
    const updated = [...subtitles, newSub].sort((a, b) => a.start - b.start);
    // Re-index
    const reindexed = updated.map((sub, idx) => ({ ...sub, id: idx + 1 }));
    setSubtitles(reindexed);
  };

  // Auto-scroll active subtitle card into view
  useEffect(() => {
    const activeCard = containerRef.current?.querySelector(".subtitle-card-active");
    if (activeCard) {
      activeCard.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
      });
    }
  }, [currentTime]);

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      {/* Editor Headers */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 20px", borderBottom: "1px solid var(--border-color)", backgroundColor: "rgba(255,255,255,0.01)" }}>
        <div>
          <h3 style={{ fontWeight: 600, fontSize: "1rem", color: "#FFFFFF" }}>Subtitles Editor</h3>
          <p style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>
            Click text to edit or seek video player. Adjust timing format MM:SS.CS
          </p>
        </div>
        <button onClick={addSubtitle} className="btn btn-secondary" style={{ padding: "6px 12px", fontSize: "0.8125rem" }}>
          <Plus size={14} /> Add Block
        </button>
      </div>

      {/* Editor Content Area */}
      <div 
        ref={containerRef}
        className="scroller"
        style={{ flex: 1, overflowY: "auto", padding: "20px", display: "flex", flexDirection: "column", gap: "12px" }}
      >
        {subtitles.length === 0 ? (
          <div style={{ textAlign: "center", padding: "40px", color: "var(--text-dim)", fontSize: "0.875rem" }}>
            No subtitle blocks. Click 'Add Block' to create one.
          </div>
        ) : (
          subtitles.map((sub) => {
            const isActive = currentTime >= sub.start && currentTime <= sub.end;
            return (
              <div 
                key={sub.id}
                className={isActive ? "subtitle-card-active" : ""}
                style={{ 
                  display: "flex", 
                  flexDirection: "column", 
                  gap: "10px", 
                  padding: "16px", 
                  backgroundColor: isActive ? "var(--bg-card-hover)" : "var(--bg-card)",
                  borderRadius: "var(--radius-md)",
                  border: isActive ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                  boxShadow: isActive ? "0 4px 12px rgba(108, 99, 255, 0.15)" : "none",
                  transition: "all 0.2s ease"
                }}
              >
                {/* Header of Block */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span style={{ fontSize: "0.75rem", fontWeight: 700, padding: "2px 6px", background: isActive ? "var(--primary)" : "rgba(255,255,255,0.06)", color: "#FFFFFF", borderRadius: "4px" }}>
                      #{sub.id}
                    </span>
                    {Object.keys(sub.styleOverrides || {}).length > 0 && <span title="Customized subtitle" style={{ width: 7, height: 7, borderRadius: "50%", background: "#A78BFA" }} />}
                    {sub.edited && <span title="This text was edited" style={{ fontSize: ".65rem", color: "#34D399", background: "rgba(52,211,153,.1)", padding: "2px 5px", borderRadius: 4 }}>Edited</span>}
                    
                    {/* Editable Timing Inputs */}
                    <div style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "0.8125rem", color: "var(--text-muted)" }}>
                      <Clock size={12} style={{ color: isActive ? "var(--primary)" : "var(--text-dim)" }} />
                      <input 
                        type="text"
                        defaultValue={formatSeconds(sub.start)}
                        onBlur={(e) => handleTimeChange(sub.id, "start", e.target.value)}
                        style={{ width: "65px", background: "rgba(0,0,0,0.2)", border: "1px solid var(--border-color)", borderRadius: "4px", color: "#FFFFFF", fontSize: "0.75rem", textAlign: "center", outline: "none" }}
                      />
                      <span>→</span>
                      <input 
                        type="text"
                        defaultValue={formatSeconds(sub.end)}
                        onBlur={(e) => handleTimeChange(sub.id, "end", e.target.value)}
                        style={{ width: "65px", background: "rgba(0,0,0,0.2)", border: "1px solid var(--border-color)", borderRadius: "4px", color: "#FFFFFF", fontSize: "0.75rem", textAlign: "center", outline: "none" }}
                      />
                    </div>
                  </div>
                  
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <button onClick={() => onCustomize?.(sub)} className="btn btn-secondary" style={{ padding: "3px 7px", fontSize: ".68rem" }}>Customize</button>
                  <button onClick={() => onCopyStyle?.(sub)} className="btn btn-secondary" style={{ padding: "3px 7px", fontSize: ".68rem" }}>Copy</button>
                  <button onClick={() => onPasteStyle?.(sub)} className="btn btn-secondary" style={{ padding: "3px 7px", fontSize: ".68rem" }}>Paste</button>
                  <button 
                    onClick={() => deleteSubtitle(sub.id)}
                    style={{ background: "none", border: "none", color: "var(--text-dim)", cursor: "pointer", transition: "color 0.2s" }}
                    onMouseEnter={(e) => e.currentTarget.style.color = "#EF4444"}
                    onMouseLeave={(e) => e.currentTarget.style.color = "var(--text-dim)"}
                  >
                    <Trash2 size={14} />
                  </button>
                  </div>
                </div>

                {/* Subtitle textarea */}
                <textarea 
                  value={sub.text}
                  onChange={(e) => handleTextChange(sub.id, e.target.value)}
                  onClick={() => onSeek(sub.start)}
                  rows={2}
                  style={{ 
                    width: "100%", 
                    background: "transparent", 
                    border: "none", 
                    resize: "none", 
                    color: isActive ? "#FFFFFF" : "var(--text-main)", 
                    fontFamily: "inherit", 
                    fontSize: "0.875rem", 
                    lineHeight: 1.4,
                    outline: "none",
                    cursor: "pointer"
                  }}
                  placeholder="Enter subtitle text..."
                />
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
