import React from "react";
import { BookOpen, Clock, Globe, BarChart2, Compass, MessageSquare } from "lucide-react";

export default function AnalyticsPanel({ analytics, onSeek }) {
  const {
    summary,
    chapters,
    word_count,
    reading_time_min,
    speaking_speed_wpm,
    language
  } = analytics;

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      {/* Header */}
      <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-color)", backgroundColor: "rgba(255,255,255,0.01)" }}>
        <h3 style={{ fontWeight: 600, fontSize: "1rem", color: "#FFFFFF" }}>Analytics & AI Insights</h3>
        <p style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>
          Automatically computed statistics and generated milestones of the transcribed audio.
        </p>
      </div>

      {/* Content */}
      <div className="scroller" style={{ flex: 1, overflowY: "auto", padding: "24px", display: "flex", flexDirection: "column", gap: "24px" }}>
        
        {/* STATS GRID */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "12px" }}>
          
          {/* Word Count */}
          <div className="glass" style={{ padding: "16px", borderRadius: "var(--radius-md)", display: "flex", alignItems: "center", gap: "12px" }}>
            <div style={{ padding: "8px", background: "rgba(108, 99, 255, 0.08)", borderRadius: "6px", color: "var(--primary)" }}>
              <BarChart2 size={18} />
            </div>
            <div>
              <p style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Total Words</p>
              <p style={{ fontSize: "1.125rem", fontWeight: 700, color: "#FFFFFF" }}>{word_count || 0}</p>
            </div>
          </div>

          {/* Reading Time */}
          <div className="glass" style={{ padding: "16px", borderRadius: "var(--radius-md)", display: "flex", alignItems: "center", gap: "12px" }}>
            <div style={{ padding: "8px", background: "rgba(108, 99, 255, 0.08)", borderRadius: "6px", color: "var(--primary)" }}>
              <BookOpen size={18} />
            </div>
            <div>
              <p style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Reading Time</p>
              <p style={{ fontSize: "1.125rem", fontWeight: 700, color: "#FFFFFF" }}>{reading_time_min || 0} min</p>
            </div>
          </div>

          {/* Speaking Speed */}
          <div className="glass" style={{ padding: "16px", borderRadius: "var(--radius-md)", display: "flex", alignItems: "center", gap: "12px" }}>
            <div style={{ padding: "8px", background: "rgba(108, 99, 255, 0.08)", borderRadius: "6px", color: "var(--primary)" }}>
              <Clock size={18} />
            </div>
            <div>
              <p style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Speaking Speed</p>
              <p style={{ fontSize: "1.125rem", fontWeight: 700, color: "#FFFFFF" }}>{speaking_speed_wpm || 0} WPM</p>
            </div>
          </div>

          {/* Detected Language */}
          <div className="glass" style={{ padding: "16px", borderRadius: "var(--radius-md)", display: "flex", alignItems: "center", gap: "12px" }}>
            <div style={{ padding: "8px", background: "rgba(108, 99, 255, 0.08)", borderRadius: "6px", color: "var(--primary)" }}>
              <Globe size={18} />
            </div>
            <div>
              <p style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Language</p>
              <p style={{ fontSize: "1.125rem", fontWeight: 700, color: "#FFFFFF" }}>{language || "English"}</p>
            </div>
          </div>

        </div>

        {/* SUMMARY SECTION */}
        <div>
          <h4 style={{ fontSize: "0.875rem", fontWeight: 600, color: "#FFFFFF", marginBottom: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
            <MessageSquare size={16} color="var(--primary)" /> Extracted Summary
          </h4>
          <div className="glass" style={{ padding: "16px 20px", borderRadius: "var(--radius-md)", fontSize: "0.875rem", color: "var(--text-main)", lineHeight: "1.6", textAlign: "left" }}>
            {summary || "No summary was generated."}
          </div>
        </div>

        {/* CHAPTERS TIMESTAMPS */}
        <div>
          <h4 style={{ fontSize: "0.875rem", fontWeight: 600, color: "#FFFFFF", marginBottom: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
            <Compass size={16} color="var(--primary)" /> Content Milestones & Chapters
          </h4>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {!chapters || chapters.length === 0 ? (
              <div style={{ textAlign: "center", padding: "20px", color: "var(--text-dim)", fontSize: "0.8125rem" }}>
                No chapter timestamps generated.
              </div>
            ) : (
              chapters.map((ch, idx) => (
                <button
                  key={idx}
                  onClick={() => onSeek(ch.seconds)}
                  className="btn btn-secondary"
                  style={{ 
                    justifyContent: "flex-start", 
                    width: "100%", 
                    padding: "12px 16px", 
                    gap: "16px",
                    borderRadius: "var(--radius-md)"
                  }}
                >
                  <span style={{ fontSize: "0.75rem", fontFamily: "monospace", color: "var(--primary)", fontWeight: "bold", background: "rgba(108, 99, 255, 0.08)", padding: "4px 8px", borderRadius: "4px" }}>
                    {ch.time}
                  </span>
                  <span style={{ fontSize: "0.8125rem", color: "#FFFFFF", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textAlign: "left" }}>
                    {ch.title}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
