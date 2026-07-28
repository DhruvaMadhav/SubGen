import React from "react";
import { Sliders, Type, Layout, Grid } from "lucide-react";

export default function Customizer({ styleConfig, setStyleConfig }) {
  const updateStyle = (key, value) => {
    setStyleConfig((prev) => ({
      ...prev,
      [key]: value
    }));
  };

  const fonts = ["Arial", "Inter", "JetBrains Mono", "Courier New", "Times New Roman", "Impact"];
  const alignments = ["left", "center", "right"];

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }} className="scroller">
      {/* Title Header */}
      <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-color)", backgroundColor: "rgba(255,255,255,0.01)" }}>
        <h3 style={{ fontWeight: 600, fontSize: "1rem", color: "#FFFFFF" }}>Appearance Styles</h3>
        <p style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>
          Customize subtitles appearance. Changes reflect live on the video player overlay.
        </p>
      </div>

      {/* Settings Grid Panel */}
      <div className="scroller" style={{ flex: 1, overflowY: "auto", padding: "20px", display: "flex", flexDirection: "column", gap: "24px" }}>
        
        {/* SECTION 1: Text Typography */}
        <div>
          <h4 style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.875rem", fontWeight: 600, color: "#FFFFFF", marginBottom: "16px" }}>
            <Type size={16} color="var(--primary)" /> Typography
          </h4>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            
            {/* Font Family */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>Font Family</label>
              <select 
                value={styleConfig.fontFamily}
                onChange={(e) => updateStyle("fontFamily", e.target.value)}
                style={{ width: "160px", background: "#1C1C24", border: "1px solid var(--border-color)", borderRadius: "6px", color: "#FFFFFF", padding: "6px 8px", outline: "none", fontSize: "0.8125rem" }}
              >
                {fonts.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </div>

            {/* Font Size */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem" }}>
                <span style={{ color: "var(--text-muted)" }}>Font Size</span>
                <span style={{ color: "#FFFFFF", fontWeight: 600 }}>{styleConfig.fontSize}px</span>
              </div>
              <input 
                type="range" 
                min="12" 
                max="64" 
                value={styleConfig.fontSize}
                onChange={(e) => updateStyle("fontSize", parseInt(e.target.value))}
                style={{ width: "100%", accentColor: "var(--primary)" }}
              />
            </div>

            {/* Font Weight */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>Font Weight</label>
              <select 
                value={styleConfig.fontWeight}
                onChange={(e) => updateStyle("fontWeight", e.target.value)}
                style={{ width: "160px", background: "#1C1C24", border: "1px solid var(--border-color)", borderRadius: "6px", color: "#FFFFFF", padding: "6px 8px", outline: "none", fontSize: "0.8125rem" }}
              >
                <option value="normal">Normal</option>
                <option value="bold">Bold</option>
              </select>
            </div>

            {/* Line Spacing */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem" }}>
                <span style={{ color: "var(--text-muted)" }}>Line Spacing</span>
                <span style={{ color: "#FFFFFF", fontWeight: 600 }}>{styleConfig.lineSpacing}</span>
              </div>
              <input 
                type="range" 
                min="1" 
                max="2.5" 
                step="0.1"
                value={styleConfig.lineSpacing}
                onChange={(e) => updateStyle("lineSpacing", parseFloat(e.target.value))}
                style={{ width: "100%", accentColor: "var(--primary)" }}
              />
            </div>

            {/* Color Pickers */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "4px" }}>
              <label style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>Text Color</label>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <input 
                  type="color" 
                  value={styleConfig.textColor}
                  onChange={(e) => updateStyle("textColor", e.target.value)}
                  style={{ width: "32px", height: "24px", border: "none", borderRadius: "4px", cursor: "pointer", background: "none" }}
                />
                <span style={{ fontSize: "0.75rem", fontFamily: "monospace" }}>{styleConfig.textColor}</span>
              </div>
            </div>

          </div>
        </div>

        <hr style={{ border: "none", borderTop: "1px solid var(--border-color)" }} />

        {/* SECTION 2: Outlines and Shadows */}
        <div>
          <h4 style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.875rem", fontWeight: 600, color: "#FFFFFF", marginBottom: "16px" }}>
            <Sliders size={16} color="var(--primary)" /> Outline & Shadows
          </h4>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            
            {/* Outline Color */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>Outline Color</label>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <input 
                  type="color" 
                  value={styleConfig.outlineColor}
                  onChange={(e) => updateStyle("outlineColor", e.target.value)}
                  style={{ width: "32px", height: "24px", border: "none", borderRadius: "4px", cursor: "pointer", background: "none" }}
                />
                <span style={{ fontSize: "0.75rem", fontFamily: "monospace" }}>{styleConfig.outlineColor}</span>
              </div>
            </div>

            {/* Outline Thickness */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem" }}>
                <span style={{ color: "var(--text-muted)" }}>Outline Thickness</span>
                <span style={{ color: "#FFFFFF", fontWeight: 600 }}>{styleConfig.outlineThickness}px</span>
              </div>
              <input 
                type="range" 
                min="0" 
                max="8" 
                step="0.5"
                value={styleConfig.outlineThickness}
                onChange={(e) => updateStyle("outlineThickness", parseFloat(e.target.value))}
                style={{ width: "100%", accentColor: "var(--primary)" }}
              />
            </div>

            {/* Shadow Depth */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem" }}>
                <span style={{ color: "var(--text-muted)" }}>Shadow Depth</span>
                <span style={{ color: "#FFFFFF", fontWeight: 600 }}>{styleConfig.shadow}px</span>
              </div>
              <input 
                type="range" 
                min="0" 
                max="10" 
                value={styleConfig.shadow}
                onChange={(e) => updateStyle("shadow", parseInt(e.target.value))}
                style={{ width: "100%", accentColor: "var(--primary)" }}
              />
            </div>

          </div>
        </div>

        <hr style={{ border: "none", borderTop: "1px solid var(--border-color)" }} />

        {/* SECTION 3: Background Box (Card Box) */}
        <div>
          <h4 style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.875rem", fontWeight: 600, color: "#FFFFFF", marginBottom: "16px" }}>
            <Layout size={16} color="var(--primary)" /> Background Container
          </h4>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            
            {/* Toggle Background Box */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>Background Box</label>
              <input 
                type="checkbox" 
                checked={styleConfig.backgroundBox}
                onChange={(e) => updateStyle("backgroundBox", e.target.checked)}
                style={{ width: "16px", height: "16px", accentColor: "var(--primary)", cursor: "pointer" }}
              />
            </div>

            {styleConfig.backgroundBox && (
              <>
                {/* Back Color */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <label style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>Box Color</label>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <input 
                      type="color" 
                      value={styleConfig.backColor}
                      onChange={(e) => updateStyle("backColor", e.target.value)}
                      style={{ width: "32px", height: "24px", border: "none", borderRadius: "4px", cursor: "pointer", background: "none" }}
                    />
                    <span style={{ fontSize: "0.75rem", fontFamily: "monospace" }}>{styleConfig.backColor}</span>
                  </div>
                </div>

                {/* Background Opacity */}
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem" }}>
                    <span style={{ color: "var(--text-muted)" }}>Box Opacity</span>
                    <span style={{ color: "#FFFFFF", fontWeight: 600 }}>{Math.round(styleConfig.backgroundOpacity * 100)}%</span>
                  </div>
                  <input 
                    type="range" 
                    min="0" 
                    max="1" 
                    step="0.05"
                    value={styleConfig.backgroundOpacity}
                    onChange={(e) => updateStyle("backgroundOpacity", parseFloat(e.target.value))}
                    style={{ width: "100%", accentColor: "var(--primary)" }}
                  />
                </div>

                {/* Border Radius */}
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem" }}>
                    <span style={{ color: "var(--text-muted)" }}>Border Radius</span>
                    <span style={{ color: "#FFFFFF", fontWeight: 600 }}>{styleConfig.borderRadius}px</span>
                  </div>
                  <input 
                    type="range" 
                    min="0" 
                    max="20" 
                    value={styleConfig.borderRadius}
                    onChange={(e) => updateStyle("borderRadius", parseInt(e.target.value))}
                    style={{ width: "100%", accentColor: "var(--primary)" }}
                  />
                </div>
              </>
            )}

          </div>
        </div>

        <hr style={{ border: "none", borderTop: "1px solid var(--border-color)" }} />

        {/* SECTION 4: Positions and Layout */}
        <div>
          <h4 style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.875rem", fontWeight: 600, color: "#FFFFFF", marginBottom: "16px" }}>
            <Grid size={16} color="var(--primary)" /> Placement & Safe Margin
          </h4>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            
            {/* Alignment */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>Alignment</label>
              <select 
                value={styleConfig.alignment}
                onChange={(e) => updateStyle("alignment", e.target.value)}
                style={{ width: "160px", background: "#1C1C24", border: "1px solid var(--border-color)", borderRadius: "6px", color: "#FFFFFF", padding: "6px 8px", outline: "none", fontSize: "0.8125rem", textTransform: "capitalize" }}
              >
                {alignments.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>

            {/* Bottom Offset */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem" }}>
                <span style={{ color: "var(--text-muted)" }}>Bottom Offset</span>
                <span style={{ color: "#FFFFFF", fontWeight: 600 }}>{styleConfig.bottomOffset}px</span>
              </div>
              <input 
                type="range" 
                min="10" 
                max="200" 
                value={styleConfig.bottomOffset}
                onChange={(e) => updateStyle("bottomOffset", parseInt(e.target.value))}
                style={{ width: "100%", accentColor: "var(--primary)" }}
              />
            </div>

            {/* Safe Margins */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem" }}>
                <span style={{ color: "var(--text-muted)" }}>Safe Margins</span>
                <span style={{ color: "#FFFFFF", fontWeight: 600 }}>{styleConfig.safeMargin}px</span>
              </div>
              <input 
                type="range" 
                min="10" 
                max="100" 
                value={styleConfig.safeMargin}
                onChange={(e) => updateStyle("safeMargin", parseInt(e.target.value))}
                style={{ width: "100%", accentColor: "var(--primary)" }}
              />
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}
