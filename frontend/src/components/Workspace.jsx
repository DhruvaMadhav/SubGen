import React, { useState } from "react";
import { Edit3, Sliders, BarChart2, Download, ArrowLeft } from "lucide-react";
import VideoPlayer from "./VideoPlayer";
import Editor from "./Editor";
import Customizer from "./Customizer";
import Exporter from "./Exporter";
import AnalyticsPanel from "./AnalyticsPanel";

const DEFAULT_STYLE = {
  fontFamily: "Inter",
  fontSize: 24,
  fontWeight: "700",
  textColor: "#FFFFFF",
  textOpacity: 1,
  colorMode: "single",
  gradientColor: "#A78BFA",
  gradientDirection: "90deg",
  highlightColor: "#FFD54A",
  highlightEnabled: true,
  highlightBackground: "#000000",
  highlightScale: 1.08,
  highlightBold: true,
  highlightAnimation: "pop",
  italic: false,
  underline: false,
  uppercase: false,
  letterSpacing: 0,
  wordSpacing: 0,
  maxCharsPerLine: 36,
  maxLines: 2,
  outlineColor: "#000000",
  outlineThickness: 2.0,
  outlineEnabled: true,
  shadowEnabled: false,
  shadowColor: "#000000",
  shadowOffsetX: 2,
  shadowOffsetY: 2,
  shadowBlur: 3,
  shadow: 0,
  backgroundBox: false,
  backgroundStyle: "none",
  backColor: "#000000",
  backgroundOpacity: 0.5,
  paddingX: 12,
  paddingY: 6,
  borderRadius: 6,
  alignment: "center",
  position: "bottom-center",
  horizontalOffset: 0,
  verticalOffset: 0,
  maxWidth: 85,
  bottomOffset: 30,
  safeMargin: 20,
  lineSpacing: 1.3,
  entranceAnimation: "fade",
  animationDuration: 0.25
};

export default function Workspace({ 
  fileUrl, 
  fileMeta, 
  subtitles, 
  setSubtitles, 
  analytics, 
  onBack, 
  backendUrl 
}) {
  const [currentTime, setCurrentTime] = useState(0);
  const [styleConfig, setStyleConfig] = useState(DEFAULT_STYLE);
  const [activeTab, setActiveTab] = useState("editor");

  const isVideo = fileMeta.isVideo;

  const tabs = [
    { id: "editor", name: "Editor", icon: <Edit3 size={14} /> },
    { id: "customize", name: "Customize", icon: <Sliders size={14} /> },
    { id: "analytics", name: "Insights", icon: <BarChart2 size={14} /> },
    { id: "export", name: "Export", icon: <Download size={14} /> }
  ];

  const handleSeek = (time) => {
    setCurrentTime(time);
  };

  return (
    <div className="workspace-container animate-fade-in" style={{ height: "100vh", display: "grid" }}>
      
      {/* Left Panel: Preview Frame */}
      <div style={{ display: "flex", flexDirection: "column", borderRight: "1px solid var(--border-color)", padding: "24px", overflowY: "auto", backgroundColor: "rgba(0,0,0,0.1)" }} className="scroller">
        
        {/* Workspace Toolbar Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
          <button onClick={onBack} className="btn btn-secondary" style={{ padding: "6px 12px", fontSize: "0.8125rem" }}>
            <ArrowLeft size={14} /> Upload New File
          </button>
          <div style={{ fontSize: "0.8125rem", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ display: "inline-block", width: "8px", height: "8px", borderRadius: "50%", backgroundColor: "#34D399" }} />
            {fileMeta.filename}
          </div>
        </div>

        {/* Live Subtitled Player Container */}
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ width: "100%", maxWidth: "960px", boxShadow: "var(--shadow-lg)", borderRadius: "var(--radius-md)", overflow: "hidden", border: "1px solid var(--border-color)" }}>
            <VideoPlayer 
              fileUrl={fileUrl}
              isVideo={isVideo}
              currentTime={currentTime}
              setCurrentTime={setCurrentTime}
              subtitles={subtitles}
              styleConfig={styleConfig}
            />
          </div>
        </div>
      </div>

      {/* Right Panel: Side Panel Panel Controllers */}
      <div style={{ display: "flex", flexDirection: "column", height: "100%", maxHeight: "100vh", backgroundColor: "rgba(10, 10, 12, 0.6)" }} className="glass">
        
        {/* Tabs Headers */}
        <div style={{ display: "flex", borderBottom: "1px solid var(--border-color)", padding: "4px 8px 0 8px" }}>
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "14px 16px",
                  background: "none",
                  border: "none",
                  borderBottom: isActive ? "2px solid var(--primary)" : "2px solid transparent",
                  color: isActive ? "#FFFFFF" : "var(--text-muted)",
                  fontWeight: isActive ? 600 : 400,
                  fontSize: "0.875rem",
                  cursor: "pointer",
                  transition: "all 0.15s ease"
                }}
              >
                {tab.icon}
                {tab.name}
              </button>
            );
          })}
        </div>

        {/* Tab Contents Frame */}
        <div style={{ flex: 1, overflow: "hidden", position: "relative" }}>
          {activeTab === "editor" && (
            <Editor 
              subtitles={subtitles}
              setSubtitles={setSubtitles}
              currentTime={currentTime}
              onSeek={handleSeek}
            />
          )}

          {activeTab === "customize" && (
            <Customizer 
              styleConfig={styleConfig}
              setStyleConfig={setStyleConfig}
            />
          )}

          {activeTab === "analytics" && (
            <AnalyticsPanel 
              analytics={analytics}
              onSeek={handleSeek}
            />
          )}

          {activeTab === "export" && (
            <Exporter 
              fileId={fileMeta.fileId}
              subtitles={subtitles}
              styleConfig={styleConfig}
              backendUrl={backendUrl}
            />
          )}
        </div>

      </div>

    </div>
  );
}
