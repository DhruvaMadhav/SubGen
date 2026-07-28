import React, { useState, useRef } from "react";
import { Upload, Video, Music, ArrowRight } from "lucide-react";

export default function LandingPage({ onFileSelected, onTryDemo }) {
  const [isDragActive, setIsDragActive] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);

  const allowedExtensions = ["mp4", "mkv", "mov", "avi", "mp3", "wav", "m4a"];

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setIsDragActive(true);
    } else if (e.type === "dragleave") {
      setIsDragActive(false);
    }
  };

  const validateAndProcessFile = async (file) => {
    if (!file) return;

    const extension = file.name.split(".").pop().toLowerCase();
    if (!allowedExtensions.includes(extension)) {
      setError(`Unsupported file format. Please upload: ${allowedExtensions.join(", ").toUpperCase()}`);
      return;
    }

    setError("");
    
    // Retrieve estimated duration client-side
    let duration = 0;
    try {
      duration = await getMediaDuration(file);
    } catch (e) {
      console.warn("Could not retrieve duration client-side:", e);
    }

    onFileSelected(file, duration);
  };

  const getMediaDuration = (file) => {
    return new Promise((resolve) => {
      const type = file.type;
      const isVideo = type.startsWith("video/") || ["mp4", "mkv", "mov", "avi"].includes(file.name.split(".").pop().toLowerCase());
      const element = document.createElement(isVideo ? "video" : "audio");
      element.preload = "metadata";
      element.src = URL.createObjectURL(file);
      element.onloadedmetadata = () => {
        const dur = element.duration;
        URL.revokeObjectURL(element.src);
        resolve(dur);
      };
      element.onerror = () => {
        resolve(0);
      };
    });
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndProcessFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      validateAndProcessFile(e.target.files[0]);
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current.click();
  };

  return (
    <div className="landing-layout scroller" style={{ height: "100vh", overflowY: "auto", display: "flex", flexDirection: "column" }}>
      {/* Top Navigation */}
      <header className="glass" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 40px", position: "sticky", top: 0, zIndex: 100, borderTop: "none", borderLeft: "none", borderRight: "none" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "1.25rem", color: "#FFFFFF" }}>
          <span style={{ display: "inline-flex", padding: "6px", background: "var(--primary)", borderRadius: "6px" }}>
            <Video size={18} color="#FFFFFF" />
          </span>
          SubGen
        </div>
        <nav style={{ display: "flex", gap: "24px", alignItems: "center" }}>
          <a href="#features" style={{ color: "var(--text-muted)", textDecoration: "none", fontSize: "0.875rem" }}>Features</a>
          <a href="#how-it-works" style={{ color: "var(--text-muted)", textDecoration: "none", fontSize: "0.875rem" }}>How It Works</a>
          <a href="#faq" style={{ color: "var(--text-muted)", textDecoration: "none", fontSize: "0.875rem" }}>FAQ</a>
          <a href="https://github.com" target="_blank" rel="noopener noreferrer" style={{ color: "var(--text-muted)", textDecoration: "none", fontSize: "0.875rem", display: "flex", alignItems: "center", gap: "4px" }}>
            <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"></path>
            </svg> 
            GitHub
          </a>
        </nav>

        <div>
          <button onClick={triggerFileInput} className="btn btn-primary" style={{ padding: "8px 16px" }}>
            Generate Now <ArrowRight size={14} />
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <main style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", maxWidth: "800px", margin: "0 auto", padding: "60px 24px", textAlign: "center" }}>
        
        {/* Large Heading */}
        <h1 style={{ fontSize: "3.5rem", fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.1, color: "#FFFFFF", marginBottom: "16px" }}>
          Fast. Accurate.<br />
          <span style={{ background: "linear-gradient(135deg, #A8A4FF 0%, var(--primary) 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>Beautiful Subtitles.</span>
        </h1>
        
        {/* Supporting Text */}
        <p style={{ color: "var(--text-muted)", fontSize: "1.125rem", maxWidth: "600px", lineHeight: 1.6, marginBottom: "40px" }}>
          Generate perfectly timed subtitles for your videos and audio files in seconds.
          Customize them exactly how you want and export them instantly.
        </p>

        {/* Drag and Drop Upload Area */}
        <div 
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          onClick={triggerFileInput}
          className={`glass ${isDragActive ? "animate-pulse-glow" : ""}`}
          style={{ 
            width: "100%", 
            maxWidth: "600px", 
            padding: "48px 24px", 
            borderRadius: "var(--radius-lg)", 
            border: isDragActive ? "2px dashed var(--primary)" : "1px dashed var(--border-color)", 
            backgroundColor: isDragActive ? "rgba(108, 99, 255, 0.05)" : "var(--glass-bg)", 
            cursor: "pointer",
            transition: "all 0.2s ease",
            marginBottom: "32px"
          }}
        >
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileChange} 
            style={{ display: "none" }} 
            accept=".mp4,.mkv,.mov,.avi,.mp3,.wav,.m4a"
          />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "16px" }}>
            <div style={{ padding: "16px", background: "rgba(108, 99, 255, 0.08)", borderRadius: "50%", color: "var(--primary)" }}>
              <Upload size={32} />
            </div>
            <div>
              <p style={{ fontWeight: 600, fontSize: "1rem", color: "#FFFFFF", marginBottom: "4px" }}>
                Drag and drop your file here, or <span style={{ color: "var(--primary)" }}>browse</span>
              </p>
              <p style={{ fontSize: "0.8125rem", color: "var(--text-dim)" }}>
                Supports MP4, MKV, MOV, AVI, MP3, WAV, M4A
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div style={{ color: "#F87171", fontSize: "0.875rem", marginBottom: "20px", padding: "8px 16px", background: "rgba(239, 68, 68, 0.1)", borderRadius: "6px", border: "1px solid rgba(239, 68, 68, 0.2)" }}>
            {error}
          </div>
        )}

        {/* CTA Buttons */}
        <div style={{ display: "flex", gap: "16px", marginBottom: "48px" }}>
          <button onClick={triggerFileInput} className="btn btn-primary" style={{ padding: "12px 24px" }}>
            Upload File
          </button>
          <button onClick={onTryDemo} className="btn btn-secondary" style={{ padding: "12px 24px" }}>
            Try Demo
          </button>
        </div>

        {/* Trust Badges */}
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "24px" }}>
          {[
            "No Sign Up",
            "Free",
            "Fast Processing",
            "Multiple Export Formats"
          ].map((badge) => (
            <div key={badge} style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.8125rem", fontWeight: 500, color: "var(--text-muted)" }}>
              <span style={{ color: "var(--primary)" }}>✓</span> {badge}
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
