import React, { useEffect, useState } from "react";
import { Loader2, Film, FileAudio, X } from "lucide-react";

export default function ProcessingScreen({ file, duration, uploadProgress, onCancel }) {
  const [activeStep, setActiveStep] = useState(0);
  const [simulatedProgress, setSimulatedProgress] = useState(0);

  const steps = [
    "Uploading file...",
    "Listening to your audio...",
    "Creating subtitles...",
    "Fine-tuning the timing...",
    "Adding finishing touches...",
    "Almost done..."
  ];

  // Helper to format file size
  const formatBytes = (bytes, decimals = 2) => {
    if (!bytes) return "0 Bytes";
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
  };

  // Helper to format duration
  const formatDuration = (seconds) => {
    if (!seconds) return "Unknown duration";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    if (mins > 0) {
      return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
  };

  useEffect(() => {
    // Stage 1: Uploading. Governed by real upload progress
    if (uploadProgress < 100) {
      setActiveStep(0);
      setSimulatedProgress(Math.floor(uploadProgress * 0.3)); // map upload to 0% - 30%
    } else {
      setActiveStep(1);
      
      const estimatedWaitTime = Math.min(60, Math.max(12, duration * 0.3)) * 1000;
      const intervalDuration = 200;
      const totalSteps = estimatedWaitTime / intervalDuration;
      let stepCount = 0;

      const timer = setInterval(() => {
        stepCount++;
        // Map remaining 30% to 98%
        const ratio = stepCount / totalSteps;
        const pct = 30 + Math.floor(ratio * 68);
        const clampedPct = Math.min(98, pct);
        setSimulatedProgress(clampedPct);

        // Adjust active steps based on progress percent
        if (clampedPct < 40) {
          setActiveStep(1); // Extracting Audio
        } else if (clampedPct < 70) {
          setActiveStep(2); // Analyzing Speech
        } else if (clampedPct < 85) {
          setActiveStep(3); // Generating Subtitles
        } else if (clampedPct < 95) {
          setActiveStep(4); // Optimizing Timing
        } else {
          setActiveStep(5); // Finalizing
        }
      }, intervalDuration);

      return () => clearInterval(timer);
    }
  }, [uploadProgress, duration]);


  const isVideo = file?.type.startsWith("video/") || ["mp4", "mkv", "mov", "avi"].includes(file?.name.split(".").pop().toLowerCase());

  return (
    <div style={{ height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px" }}>
      <div className="glass" style={{ width: "100%", maxWidth: "520px", padding: "40px", borderRadius: "var(--radius-lg)", position: "relative" }}>
        
        {/* Cancel Button */}
        <button 
          onClick={onCancel}
          style={{ position: "absolute", top: "20px", right: "20px", background: "none", border: "none", color: "var(--text-dim)", cursor: "pointer" }}
          title="Cancel Transcription"
        >
          <X size={20} />
        </button>

        {/* File Detail header */}
        <div style={{ display: "flex", gap: "16px", alignItems: "center", marginBottom: "32px", paddingBottom: "20px", borderBottom: "1px solid var(--border-color)" }}>
          <div style={{ padding: "12px", background: "rgba(255, 255, 255, 0.04)", borderRadius: "var(--radius-md)", color: "var(--primary)" }}>
            {isVideo ? <Film size={24} /> : <FileAudio size={24} />}
          </div>
          <div style={{ overflow: "hidden", textAlign: "left" }}>
            <h3 style={{ fontWeight: 600, fontSize: "1rem", color: "#FFFFFF", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {file?.name || "Demo_Video.mp4"}
            </h3>
            <p style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>
              {formatBytes(file?.size || 12450000)} • {formatDuration(duration || 45)}
            </p>
          </div>
        </div>

        {/* Progress Bar & Number */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "8px" }}>
          <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--primary)" }}>
            {steps[activeStep]}
          </span>
          <span style={{ fontSize: "1.5rem", fontWeight: 700, color: "#FFFFFF" }}>
            {simulatedProgress}%
          </span>
        </div>

        {/* Progress Track */}
        <div style={{ width: "100%", height: "6px", backgroundColor: "rgba(255, 255, 255, 0.05)", borderRadius: "3px", overflow: "hidden", marginBottom: "32px" }}>
          <div 
            style={{ 
              width: `${simulatedProgress}%`, 
              height: "100%", 
              backgroundColor: "var(--primary)", 
              boxShadow: "0 0 10px rgba(108, 99, 255, 0.5)", 
              borderRadius: "3px", 
              transition: "width 0.2s ease" 
            }}
          />
        </div>

        {/* Animated steps */}
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {steps.map((step, idx) => {
            const isCompleted = idx < activeStep;
            const isActive = idx === activeStep;
            return (
              <div 
                key={step} 
                style={{ 
                  display: "flex", 
                  alignItems: "center", 
                  gap: "12px", 
                  textAlign: "left",
                  opacity: isCompleted ? 0.4 : isActive ? 1 : 0.2,
                  transition: "opacity 0.3s ease"
                }}
              >
                {isActive ? (
                  <Loader2 size={16} className="animate-spin-slow" style={{ color: "var(--primary)" }} />
                ) : isCompleted ? (
                  <span style={{ color: "var(--primary)", fontSize: "0.875rem", fontWeight: "bold" }}>✓</span>
                ) : (
                  <div style={{ width: "6px", height: "6px", borderRadius: "50%", backgroundColor: "rgba(255, 255, 255, 0.3)", marginLeft: "5px" }} />
                )}
                <span style={{ fontSize: "0.875rem", fontWeight: isActive ? 600 : 400, color: isActive ? "#FFFFFF" : "var(--text-main)" }}>
                  {step}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
