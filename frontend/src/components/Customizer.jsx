import React, { useRef, useState } from "react";
import { ChevronDown, ChevronRight, Type, Palette, Sparkles, ScanLine, Layers, Move, AlignJustify } from "lucide-react";

const fonts = ["Inter", "Poppins", "Montserrat", "Roboto", "Bebas Neue", "Anton", "Oswald", "Open Sans", "Playfair Display"];
const weights = [["100", "Thin"], ["300", "Light"], ["400", "Regular"], ["500", "Medium"], ["600", "SemiBold"], ["700", "Bold"], ["800", "ExtraBold"]];
const palette = ["#FFFFFF", "#FFD54A", "#6C63FF", "#22D3EE", "#34D399", "#FB7185", "#F97316", "#111827"];

const ui = { label: { fontSize: ".78rem", color: "var(--text-muted)" }, input: { background: "#1C1C24", border: "1px solid var(--border-color)", borderRadius: 6, color: "#fff", padding: "6px 8px", fontSize: ".78rem" } };

function Section({ title, icon, open, onToggle, children }) {
  const scrollTop = useRef(0);
  return <section style={{ border: "1px solid var(--border-color)", borderRadius: 10, overflow: "hidden", background: "rgba(255,255,255,.015)", display: "flex", flexDirection: "column", flex: open ? "1 1 0" : "0 0 auto", minHeight: 0 }}>
    <button onClick={onToggle} style={{ width: "100%", flexShrink: 0, display: "flex", alignItems: "center", gap: 9, padding: "13px 14px", border: 0, background: "transparent", color: "#fff", cursor: "pointer", textAlign: "left", fontWeight: 600 }}>
      {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />} {icon} {title}
    </button>
    {open && <div
      className="scroller"
      ref={node => { if (node && Math.abs(node.scrollTop - scrollTop.current) > 1) node.scrollTop = scrollTop.current; }}
      onScroll={event => { scrollTop.current = event.currentTarget.scrollTop; }}
      style={{ flex: "1 1 0", minHeight: 0, borderTop: "1px solid var(--border-color)", padding: 14, display: "flex", flexDirection: "column", gap: 14, overflowY: "auto", overscrollBehavior: "contain", scrollBehavior: "smooth" }}
    >{children}</div>}
  </section>;
}
function Row({ label, children }) { return <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}><label style={ui.label}>{label}</label>{children}</div>; }
function Range({ label, value, min, max, step = 1, suffix = "", onChange }) { return <div style={{ display: "grid", gap: 5 }}><div style={{ display: "flex", justifyContent: "space-between", ...ui.label }}><span>{label}</span><b style={{ color: "#fff" }}>{value}{suffix}</b></div><input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} style={{ width: "100%", accentColor: "var(--primary)" }} /></div>; }
function Toggle({ label, checked, onChange }) { return <Row label={label}><input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} style={{ accentColor: "var(--primary)", width: 16, height: 16 }} /></Row>; }
function Color({ label, value, onChange }) { return <div style={{ display: "grid", gap: 7 }}><Row label={label}><input type="color" value={value} onChange={e => onChange(e.target.value)} /></Row><input aria-label={`${label} hexadecimal color`} value={value} onChange={e => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && onChange(e.target.value)} style={{ ...ui.input, width: "100%", fontFamily: "monospace" }} /><div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{palette.map(color => <button key={color} aria-label={`Use ${color}`} onClick={() => onChange(color)} style={{ width: 19, height: 19, padding: 0, borderRadius: "50%", background: color, border: value === color ? "2px solid var(--primary)" : "1px solid rgba(255,255,255,.25)", cursor: "pointer" }} />)}</div></div>; }

export default function Customizer({ styleConfig, setStyleConfig, editingSubtitle, onEditGlobal, resetProperty, clearOverrides, resetGlobal }) {
  const [open, setOpen] = useState("Text");
  const set = (key, value) => setStyleConfig(previous => ({ ...previous, [key]: value }));
  const toggle = name => setOpen(open === name ? "" : name);
  const select = (value, onChange, options) => <select value={value} onChange={e => onChange(e.target.value)} style={{ ...ui.input, minWidth: 145 }}>{options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>;

  return <div style={{ height: "100%", minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
    <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-color)" }}><h3 style={{ fontSize: "1rem", color: "#fff" }}>Subtitle Style</h3><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 7 }}><p style={{ fontSize: ".75rem", color: editingSubtitle ? "#C4B5FD" : "var(--text-dim)" }}>{editingSubtitle ? `📝 Styling Subtitle #${editingSubtitle.id}` : "🌍 Styling all subtitles"}</p>{editingSubtitle ? <div style={{ display: "flex", gap: 5 }}><button className="btn btn-primary" onClick={onEditGlobal} style={{ padding: "4px 7px", fontSize: ".68rem" }}>All subtitles</button><button className="btn btn-secondary" onClick={clearOverrides} style={{ padding: "4px 7px", fontSize: ".68rem" }}>Use default style</button></div> : <button className="btn btn-secondary" onClick={resetGlobal} style={{ padding: "4px 7px", fontSize: ".68rem" }}>Reset style</button>}</div><p style={{ fontSize: ".68rem", color: "var(--text-dim)", marginTop: 6 }}>{editingSubtitle ? "Changes here affect only this subtitle." : "Changes here apply to every subtitle unless it has its own style."}</p></div>
    <div style={{ flex: "1 1 0", minHeight: 0, overflow: "hidden", padding: "14px 14px 28px", display: "flex", flexDirection: "column", gap: 10 }}>
      <Section title="Text" icon={<Type size={16} color="var(--primary)" />} open={open === "Text"} onToggle={() => toggle("Text")}>
        <Row label="Font family">{select(styleConfig.fontFamily, v => set("fontFamily", v), fonts.map(x => [x, x]))}</Row>
        <Range label="Font size" value={styleConfig.fontSize} min={12} max={120} suffix=" px" onChange={v => set("fontSize", v)} />
        <Row label="Weight">{select(String(styleConfig.fontWeight), v => set("fontWeight", v), weights)}</Row>
        <Toggle label="Italic" checked={styleConfig.italic} onChange={v => set("italic", v)} /><Toggle label="Underline" checked={styleConfig.underline} onChange={v => set("underline", v)} /><Toggle label="Uppercase" checked={styleConfig.uppercase} onChange={v => set("uppercase", v)} />
        <Range label="Letter spacing" value={styleConfig.letterSpacing} min={-2} max={12} step={.5} suffix=" px" onChange={v => set("letterSpacing", v)} /><Range label="Line height" value={styleConfig.lineSpacing} min={.8} max={2.5} step={.1} onChange={v => set("lineSpacing", v)} /><Range label="Word spacing" value={styleConfig.wordSpacing} min={0} max={20} suffix=" px" onChange={v => set("wordSpacing", v)} />
        <Range label="Max characters / line" value={styleConfig.maxCharsPerLine} min={12} max={60} onChange={v => set("maxCharsPerLine", v)} /><Range label="Maximum lines" value={styleConfig.maxLines} min={1} max={4} onChange={v => set("maxLines", v)} />
      </Section>
      <Section title="Text color" icon={<Palette size={16} color="var(--primary)" />} open={open === "Text color"} onToggle={() => toggle("Text color")}>
        <Row label="Color mode">{select(styleConfig.colorMode, v => set("colorMode", v), [["single", "Single color"], ["gradient", "Gradient"], ["perWord", "Per-word colors"], ["highlight", "Active word highlight"]])}</Row>
        <Color label="Text color" value={styleConfig.textColor} onChange={v => set("textColor", v)} />
        {styleConfig.colorMode === "gradient" && <><Color label="Gradient end" value={styleConfig.gradientColor} onChange={v => set("gradientColor", v)} /><Row label="Direction">{select(styleConfig.gradientDirection, v => set("gradientDirection", v), [["90deg", "Horizontal"], ["180deg", "Vertical"], ["45deg", "Diagonal"]])}</Row></>}
        <Range label="Text opacity" value={styleConfig.textOpacity} min={.1} max={1} step={.05} suffix="" onChange={v => set("textOpacity", v)} />
      </Section>
      <Section title="Active word highlight" icon={<Sparkles size={16} color="var(--primary)" />} open={open === "Active word highlight"} onToggle={() => toggle("Active word highlight")}>
        <Toggle label="Enable highlight" checked={styleConfig.highlightEnabled} onChange={v => set("highlightEnabled", v)} /><Color label="Highlight color" value={styleConfig.highlightColor} onChange={v => set("highlightColor", v)} /><Color label="Highlight background" value={styleConfig.highlightBackground} onChange={v => set("highlightBackground", v)} />
        <Range label="Highlight scale" value={styleConfig.highlightScale} min={1} max={1.5} step={.05} onChange={v => set("highlightScale", v)} /><Toggle label="Highlight bold" checked={styleConfig.highlightBold} onChange={v => set("highlightBold", v)} /><Row label="Animation">{select(styleConfig.highlightAnimation, v => set("highlightAnimation", v), [["none", "None"], ["pop", "Pop"], ["fade", "Fade"], ["bounce", "Bounce"], ["glow", "Glow"], ["underline", "Underline"]])}</Row>
      </Section>
      <Section title="Outline & shadow" icon={<ScanLine size={16} color="var(--primary)" />} open={open === "Outline & shadow"} onToggle={() => toggle("Outline & shadow")}>
        <Toggle label="Enable outline" checked={styleConfig.outlineEnabled} onChange={v => set("outlineEnabled", v)} /><Color label="Outline color" value={styleConfig.outlineColor} onChange={v => set("outlineColor", v)} /><Range label="Thickness" value={styleConfig.outlineThickness} min={0} max={10} step={.5} suffix=" px" onChange={v => set("outlineThickness", v)} />
        <Toggle label="Enable shadow" checked={styleConfig.shadowEnabled} onChange={v => set("shadowEnabled", v)} /><Color label="Shadow color" value={styleConfig.shadowColor} onChange={v => set("shadowColor", v)} /><Range label="Offset X" value={styleConfig.shadowOffsetX} min={-20} max={20} suffix=" px" onChange={v => set("shadowOffsetX", v)} /><Range label="Offset Y" value={styleConfig.shadowOffsetY} min={-20} max={20} suffix=" px" onChange={v => set("shadowOffsetY", v)} /><Range label="Blur" value={styleConfig.shadowBlur} min={0} max={30} suffix=" px" onChange={v => set("shadowBlur", v)} />
      </Section>
      <Section title="Background" icon={<Layers size={16} color="var(--primary)" />} open={open === "Background"} onToggle={() => toggle("Background")}>
        <Row label="Style">{select(styleConfig.backgroundStyle, v => set("backgroundStyle", v), [["none", "None"], ["solid", "Solid rectangle"], ["rounded", "Rounded rectangle"], ["capsule", "Capsule"], ["glass", "Blurred glass"]])}</Row><Color label="Background color" value={styleConfig.backColor} onChange={v => set("backColor", v)} /><Range label="Opacity" value={styleConfig.backgroundOpacity} min={0} max={1} step={.05} onChange={v => set("backgroundOpacity", v)} /><Range label="Padding X" value={styleConfig.paddingX} min={0} max={48} suffix=" px" onChange={v => set("paddingX", v)} /><Range label="Padding Y" value={styleConfig.paddingY} min={0} max={32} suffix=" px" onChange={v => set("paddingY", v)} /><Range label="Corner radius" value={styleConfig.borderRadius} min={0} max={48} suffix=" px" onChange={v => set("borderRadius", v)} />
      </Section>
      <Section title="Position & alignment" icon={<Move size={16} color="var(--primary)" />} open={open === "Position & alignment"} onToggle={() => toggle("Position & alignment")}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 5 }}>{["top-left", "top-center", "top-right", "center-left", "center", "center-right", "bottom-left", "bottom-center", "bottom-right"].map(pos => <button key={pos} onClick={() => set("position", pos)} style={{ height: 32, borderRadius: 5, border: styleConfig.position === pos ? "1px solid var(--primary)" : "1px solid var(--border-color)", background: styleConfig.position === pos ? "rgba(108,99,255,.22)" : "transparent", color: "#fff", cursor: "pointer", fontSize: ".65rem" }}>{pos.replace("-", " ")}</button>)}</div>
        <Row label="Text align">{select(styleConfig.alignment, v => set("alignment", v), [["left", "Left"], ["center", "Center"], ["right", "Right"]])}</Row><Range label="Horizontal offset" value={styleConfig.horizontalOffset} min={-200} max={200} suffix=" px" onChange={v => set("horizontalOffset", v)} /><Range label="Vertical offset" value={styleConfig.verticalOffset} min={-200} max={200} suffix=" px" onChange={v => set("verticalOffset", v)} /><Range label="Safe margin" value={styleConfig.safeMargin} min={0} max={120} suffix=" px" onChange={v => set("safeMargin", v)} /><Range label="Maximum width" value={styleConfig.maxWidth} min={30} max={100} suffix="%" onChange={v => set("maxWidth", v)} />
      </Section>
      <Section title="Subtitle animation" icon={<AlignJustify size={16} color="var(--primary)" />} open={open === "Subtitle animation"} onToggle={() => toggle("Subtitle animation")}>
        <Row label="Entrance">{select(styleConfig.entranceAnimation, v => set("entranceAnimation", v), [["none", "None"], ["fade", "Fade"], ["slideUp", "Slide up"], ["slideDown", "Slide down"], ["zoom", "Zoom"], ["pop", "Pop"], ["bounce", "Bounce"]])}</Row><Range label="Duration" value={styleConfig.animationDuration} min={.1} max={1.5} step={.1} suffix=" s" onChange={v => set("animationDuration", v)} />
      </Section>
    </div>
  </div>;
}
