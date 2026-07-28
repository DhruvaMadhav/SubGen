import React, { useState, useEffect } from "react";
import axios from "axios";
import { Download, FileText, Film, AlertTriangle, CheckCircle, Loader2 } from "lucide-react";

export default function Exporter({ fileId, subtitles, styleConfig, backendUrl }) {
  const [burnTaskId, setBurnTaskId] = useState(null);
  const [completedBurnTaskId, setCompletedBurnTaskId] = useState(null);
  const [burnStatus, setBurnStatus] = useState(null); // 'idle' | 'processing' | 'completed' | 'failed'
  const [burnProgress, setBurnProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");

  const handleTextDownload = (format) => {
    // We send a POST request with form data to trigger a native browser file attachment download
    const url = `${backendUrl}/api/download/format`;
    
    // Create temporary form
    const form = document.createElement("form");
    form.method = "POST";
    form.action = url;
    form.target = "_blank";

    const fields = {
      format: format,
      subtitles_json: JSON.stringify(subtitles),
      style_json: JSON.stringify(styleConfig)
    };

    for (const [key, value] of Object.entries(fields)) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = key;
      input.value = value;
      form.appendChild(input);
    }

    document.body.appendChild(form);
    form.submit();
    document.body.removeChild(form);
  };

  const startVideoBurn = async () => {
    setErrorMsg("");
    setCompletedBurnTaskId(null);
    setBurnStatus("processing");
    setBurnProgress(0);

    try {
      const response = await axios.post(`${backendUrl}/api/burn`, {
        file_id: fileId,
        subtitles: subtitles,
        style: styleConfig
      });
      
      const { task_id } = response.data;
      setBurnTaskId(task_id);
    } catch (e) {
      setBurnStatus("failed");
      setErrorMsg(e.response?.data?.detail || "Could not initiate video burn-in. Check backend connection.");
    }
  };

  // Poll status of FFmpeg background task
  useEffect(() => {
    if (!burnTaskId) return;

    let timer;
    const checkStatus = async () => {
      try {
        const response = await axios.get(`${backendUrl}/api/burn/status/${burnTaskId}`);
        const { status, progress, error } = response.data;
        
        setBurnProgress(progress);
        
        if (status === "completed") {
          setBurnStatus("completed");
          setCompletedBurnTaskId(burnTaskId);
          setBurnTaskId(null);
        } else if (status === "failed") {
          setBurnStatus("failed");
          setErrorMsg(error || "FFmpeg burn-in process failed.");
          setBurnTaskId(null);
        } else {
          // Keep polling
          timer = setTimeout(checkStatus, 1500);
        }
      } catch (e) {
        setBurnStatus("failed");
        setErrorMsg("Failed to fetch processing status. Network interruption.");
        setBurnTaskId(null);
      }
    };

    timer = setTimeout(checkStatus, 1000);
    return () => clearTimeout(timer);
  }, [burnTaskId, backendUrl]);

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      {/* Header */}
      <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-color)", backgroundColor: "rgba(255,255,255,0.01)" }}>
        <h3 style={{ fontWeight: 600, fontSize: "1rem", color: "#FFFFFF" }}>Export Options</h3>
        <p style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>
          Download subtitles files or export a fully rendered MP4 video with burned subtitles matching your styling.
        </p>
      </div>

      <div className="scroller" style={{ flex: 1, overflowY: "auto", padding: "24px", display: "flex", flexDirection: "column", gap: "24px" }}>
        
        {/* SUBTITLE FILE EXPORTS */}
        <div>
          <h4 style={{ fontSize: "0.875rem", fontWeight: 600, color: "#FFFFFF", marginBottom: "16px", display: "flex", alignItems: "center", gap: "8px" }}>
            <FileText size={16} color="var(--primary)" /> Download Subtitle Formats
          </h4>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
            
            {/* SRT */}
            <button onClick={() => handleTextDownload("srt")} className="btn btn-secondary" style={{ justifyContent: "space-between", padding: "14px 16px" }}>
              <div style={{ textAlign: "left" }}>
                <p style={{ fontWeight: 600, fontSize: "0.875rem" }}>SRT Format</p>
                <p style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>Standard subtitles</p>
              </div>
              <Download size={16} color="var(--primary)" />
            </button>

            {/* VTT */}
            <button onClick={() => handleTextDownload("vtt")} className="btn btn-secondary" style={{ justifyContent: "space-between", padding: "14px 16px" }}>
              <div style={{ textAlign: "left" }}>
                <p style={{ fontWeight: 600, fontSize: "0.875rem" }}>VTT Format</p>
                <p style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>Web players</p>
              </div>
              <Download size={16} color="var(--primary)" />
            </button>

            {/* ASS */}
            <button onClick={() => handleTextDownload("ass")} className="btn btn-secondary" style={{ justifyContent: "space-between", padding: "14px 16px" }}>
              <div style={{ textAlign: "left" }}>
                <p style={{ fontWeight: 600, fontSize: "0.875rem" }}>ASS Format</p>
                <p style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>Stylized subtitles</p>
              </div>
              <Download size={16} color="var(--primary)" />
            </button>

            {/* TXT */}
            <button onClick={() => handleTextDownload("txt")} className="btn btn-secondary" style={{ justifyContent: "space-between", padding: "14px 16px" }}>
              <div style={{ textAlign: "left" }}>
                <p style={{ fontWeight: 600, fontSize: "0.875rem" }}>Plain Text</p>
                <p style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>Full transcript</p>
              </div>
              <Download size={16} color="var(--primary)" />
            </button>

          </div>
        </div>

        <hr style={{ border: "none", borderTop: "1px solid var(--border-color)" }} />

        {/* MP4 BURN-IN VIDEO RENDER */}
        <div>
          <h4 style={{ fontSize: "0.875rem", fontWeight: 600, color: "#FFFFFF", marginBottom: "16px", display: "flex", alignItems: "center", gap: "8px" }}>
            <Film size={16} color="var(--primary)" /> Burn subtitles into video
          </h4>
          
          <div className="glass" style={{ padding: "20px", borderRadius: "var(--radius-md)" }}>
            <p style={{ fontSize: "0.8125rem", color: "var(--text-muted)", marginBottom: "20px", lineHeight: "1.4" }}>
              This renders a copy of your video with the custom styles, fonts, margins and sizes baked directly into the video frames. This runs on the server using FFmpeg.
            </p>

            {/* Idle State */}
            {(!burnStatus || burnStatus === "idle") && (
              <button onClick={startVideoBurn} className="btn btn-primary" style={{ width: "100%", padding: "12px" }}>
                <Film size={16} /> Render & Burn Subtitles
              </button>
            )}

            {/* Processing State */}
            {burnStatus === "processing" && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", fontSize: "0.8125rem" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--primary)", fontWeight: 500 }}>
                    <Loader2 size={14} className="animate-spin-slow" /> Rendering video frames...
                  </span>
                  <span style={{ color: "#FFFFFF", fontWeight: 600 }}>{burnProgress}%</span>
                </div>
                <div style={{ width: "100%", height: "6px", backgroundColor: "rgba(255,255,255,0.05)", borderRadius: "3px", overflow: "hidden", marginBottom: "12px" }}>
                  <div style={{ width: `${burnProgress}%`, height: "100%", backgroundColor: "var(--primary)", transition: "width 0.2s ease" }} />
                </div>
                <p style={{ fontSize: "0.75rem", color: "var(--text-dim)", textAlign: "left" }}>
                  Generating styling sheets and baking pixels. Please keep this browser window open.
                </p>
              </div>
            )}

            {/* Completed State */}
            {burnStatus === "completed" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#34D399", fontSize: "0.875rem", fontWeight: 500 }}>
                  <CheckCircle size={16} /> Render completed successfully!
                </div>
                <a 
                  href={`${backendUrl}/api/download/video/${completedBurnTaskId}`}
                  className="btn btn-primary" 
                  style={{ width: "100%", padding: "12px", textDecoration: "none" }}
                  target="_blank" 
                  rel="noopener noreferrer"
                  onClick={() => setBurnStatus("idle")} // Reset
                >
                  <Download size={16} /> Download Burned MP4
                </a>
              </div>
            )}

            {/* Failed State */}
            {burnStatus === "failed" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: "8px", color: "#F87171", fontSize: "0.875rem" }}>
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: "2px" }} />
                  <div>
                    <p style={{ fontWeight: 600 }}>Rendering Failed</p>
                    <p style={{ fontSize: "0.75rem", color: "rgba(248, 113, 113, 0.8)", marginTop: "2px" }}>{errorMsg}</p>
                  </div>
                </div>
                <button onClick={startVideoBurn} className="btn btn-secondary" style={{ width: "100%" }}>
                  Try Again
                </button>
              </div>
            )}

          </div>
        </div>

      </div>
    </div>
  );
}
