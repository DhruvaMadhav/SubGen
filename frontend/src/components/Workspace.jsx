import React, { useMemo, useRef, useState } from "react";
import { Edit3, Sliders, BarChart2, Download, ArrowLeft, RotateCcw, RotateCw } from "lucide-react";
import VideoPlayer from "./VideoPlayer";
import Editor from "./Editor";
import Customizer from "./Customizer";
import Exporter from "./Exporter";
import AnalyticsPanel from "./AnalyticsPanel";

export const DEFAULT_STYLE = {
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
  const [editingSubtitleId, setEditingSubtitleId] = useState(null);
  const [styleHistory, setStyleHistory] = useState({ past: [], future: [] });
  const styleClipboard = useRef(null);

  const isVideo = fileMeta.isVideo;

  const tabs = [
    { id: "editor", name: "Subtitles", icon: <Edit3 size={14} /> },
    { id: "customize", name: "Subtitle Style", icon: <Sliders size={14} /> },
    { id: "analytics", name: "Transcript", icon: <BarChart2 size={14} /> },
    { id: "export", name: "Download", icon: <Download size={14} /> }
  ];

  const handleSeek = (time) => {
    setCurrentTime(time);
  };
  const editingSubtitle = useMemo(() => subtitles.find(sub => sub.id === editingSubtitleId) || null, [subtitles, editingSubtitleId]);
  const snapshot = () => ({ global: styleConfig, overrides: subtitles.map(sub => ({ id: sub.id, styleOverrides: sub.styleOverrides || {} })) });
  const remember = () => setStyleHistory(history => ({ past: [...history.past.slice(-39), snapshot()], future: [] }));
  const restore = state => {
    setStyleConfig(state.global);
    setSubtitles(items => items.map(item => ({ ...item, styleOverrides: state.overrides.find(entry => entry.id === item.id)?.styleOverrides || {} })));
  };
  const updateStyle = updater => {
    remember();
    if (!editingSubtitle) return setStyleConfig(current => typeof updater === "function" ? updater(current) : updater);
    setSubtitles(items => items.map(item => {
      if (item.id !== editingSubtitle.id) return item;
      const effective = { ...styleConfig, ...(item.styleOverrides || {}) };
      const next = typeof updater === "function" ? updater(effective) : updater;
      const overrides = Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== styleConfig[key]));
      return { ...item, styleOverrides: overrides };
    }));
  };
  const resetProperty = key => {
    remember();
    if (!editingSubtitle) setStyleConfig(current => ({ ...current, [key]: DEFAULT_STYLE[key] }));
    else setSubtitles(items => items.map(item => item.id === editingSubtitle.id ? { ...item, styleOverrides: Object.fromEntries(Object.entries(item.styleOverrides || {}).filter(([name]) => name !== key)) } : item));
  };
  const clearOverrides = () => {
    if (!editingSubtitle) return;
    remember(); setSubtitles(items => items.map(item => item.id === editingSubtitle.id ? { ...item, styleOverrides: {} } : item));
  };
  const undo = () => setStyleHistory(history => { const previous = history.past.at(-1); if (!previous) return history; const current = snapshot(); restore(previous); return { past: history.past.slice(0, -1), future: [current, ...history.future] }; });
  const redo = () => setStyleHistory(history => { const next = history.future[0]; if (!next) return history; const current = snapshot(); restore(next); return { past: [...history.past, current], future: history.future.slice(1) }; });
  const copyStyle = sub => { styleClipboard.current = { ...(sub.styleOverrides || {}) }; };
  const pasteStyle = sub => { if (!styleClipboard.current) return; remember(); setSubtitles(items => items.map(item => item.id === sub.id ? { ...item, styleOverrides: { ...styleClipboard.current } } : item)); };

  return (
    <div className="workspace-container animate-fade-in" style={{ height: "100vh", display: "grid" }}>
      
      {/* Left Panel: Preview Frame */}
      <div style={{ display: "flex", flexDirection: "column", borderRight: "1px solid var(--border-color)", padding: "24px", overflowY: "auto", backgroundColor: "rgba(0,0,0,0.1)" }} className="scroller">
        
        {/* Workspace Toolbar Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
          <button onClick={onBack} className="btn btn-secondary" style={{ padding: "6px 12px", fontSize: "0.8125rem" }}>
            <ArrowLeft size={14} /> Upload Another File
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
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 2 }}><button disabled={!styleHistory.past.length} onClick={undo} title="Undo style change" className="btn btn-secondary" style={{ padding: 6, opacity: styleHistory.past.length ? 1 : .35 }}><RotateCcw size={14} /></button><button disabled={!styleHistory.future.length} onClick={redo} title="Redo style change" className="btn btn-secondary" style={{ padding: 6, opacity: styleHistory.future.length ? 1 : .35 }}><RotateCw size={14} /></button></div>
        </div>

        {/* Tab Contents Frame */}
        <div style={{ flex: "1 1 0", minHeight: 0, overflow: "hidden", position: "relative" }}>
          {activeTab === "editor" && (
            <Editor 
              subtitles={subtitles}
              setSubtitles={setSubtitles}
              currentTime={currentTime}
              onSeek={handleSeek}
              onCustomize={sub => { setEditingSubtitleId(sub.id); setActiveTab("customize"); }}
              onCopyStyle={copyStyle}
              onPasteStyle={pasteStyle}
            />
          )}

          {activeTab === "customize" && (
            <Customizer 
              styleConfig={editingSubtitle ? { ...styleConfig, ...(editingSubtitle.styleOverrides || {}) } : styleConfig}
              setStyleConfig={updateStyle}
              editingSubtitle={editingSubtitle}
              resetProperty={resetProperty}
              clearOverrides={clearOverrides}
              resetGlobal={() => { remember(); setStyleConfig(DEFAULT_STYLE); }}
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
