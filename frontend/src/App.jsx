import React, { useState, useRef } from "react";
import axios from "axios";
import LandingPage from "./components/LandingPage";
import ProcessingScreen from "./components/ProcessingScreen";
import Workspace from "./components/Workspace";

const BACKEND_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const MOCK_DEMO_SUBTITLES = [
  { id: 1, start: 0.1, end: 3.5, text: "Introducing Chromecast. The easiest way to enjoy online video..." },
  { id: 2, start: 3.6, end: 6.2, text: "and music on your TV. For just thirty-five dollars." },
  { id: 3, start: 6.3, end: 9.8, text: "Just plug it into any HDTV, connect to your home Wi-Fi network," },
  { id: 4, start: 9.9, end: 12.8, text: "and cast content from your smartphone, tablet, or laptop." },
  { id: 5, start: 12.9, end: 15.0, text: "SubGen makes editing these captions incredibly fast." }
];

const MOCK_DEMO_ANALYTICS = {
  summary: "This clip introduces Google Chromecast, describing it as an affordable $35 adapter that plugs into an HDTV. It explains how users can easily cast online video and music directly from their mobile devices or laptops using home Wi-Fi.",
  chapters: [
    { time: "00:00:00", seconds: 0.0, title: "Product Introduction" },
    { time: "00:00:06", seconds: 6.3, title: "How It Connects" },
    { time: "00:00:10", seconds: 9.9, title: "Casting Experience" }
  ],
  word_count: 52,
  reading_time_min: 0.3,
  speaking_speed_wpm: 208,
  language: "English"
};

export default function App() {
  const [view, setView] = useState("LANDING"); // LANDING | PROCESSING | WORKSPACE
  const [file, setFile] = useState(null);
  const [duration, setDuration] = useState(0);
  const [uploadProgress, setUploadProgress] = useState(0);
  
  // Workspace specific states
  const [subtitles, setSubtitles] = useState([]);
  const [fileMeta, setFileMeta] = useState({});
  const [analytics, setAnalytics] = useState({});
  const [fileUrl, setFileUrl] = useState("");

  const cancelTokenRef = useRef(null);

  const handleFileSelected = async (selectedFile, estDuration) => {
    setFile(selectedFile);
    setDuration(estDuration || 60); // fallback if metadata duration not found
    setView("PROCESSING");
    setUploadProgress(0);

    // Setup cancel token
    cancelTokenRef.current = axios.CancelToken.source();

    const formData = new FormData();
    formData.append("file", selectedFile);
    // Keep each cue concise so it appears with the phrase being spoken rather
    // than revealing and holding a later part of the sentence too early.
    formData.append("max_chars", "36");

    try {
      const response = await axios.post(`${BACKEND_URL}/api/upload`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        cancelToken: cancelTokenRef.current.token,
        onUploadProgress: (progressEvent) => {
          const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          setUploadProgress(percentCompleted);
        }
      });

      const data = response.data;

      // Extract details
      setSubtitles(data.subtitles);
      setFileMeta({
        fileId: data.file_id,
        filename: data.filename,
        size: data.size,
        duration: data.duration,
        isVideo: selectedFile.type.startsWith("video/") || ["mp4", "mkv", "mov", "avi"].includes(selectedFile.name.split(".").pop().toLowerCase())
      });
      setAnalytics({
        summary: data.summary,
        chapters: data.chapters,
        word_count: data.word_count,
        reading_time_min: data.reading_time_min,
        speaking_speed_wpm: data.speaking_speed_wpm,
        language: data.language
      });

      // Create local URL for video element playback
      const objectUrl = URL.createObjectURL(selectedFile);
      setFileUrl(objectUrl);

      setView("WORKSPACE");
    } catch (error) {
      if (axios.isCancel(error)) {
        console.log("Upload cancelled by user.");
      } else {
        alert(error.response?.data?.detail || "Transcription failed. Make sure the backend server is running and FFmpeg is configured.");
        setView("LANDING");
      }
    }
  };

  const handleCancelUpload = () => {
    if (cancelTokenRef.current) {
      cancelTokenRef.current.cancel("User aborted the process.");
    }
    setView("LANDING");
  };

  const handleTryDemo = () => {
    setView("PROCESSING");
    setUploadProgress(20);
    
    setTimeout(() => setUploadProgress(50), 300);
    setTimeout(() => setUploadProgress(100), 600);

    setTimeout(() => {
      // Inject Demo Mode parameters
      setSubtitles(MOCK_DEMO_SUBTITLES);
      setFileMeta({
        fileId: "demo-id-123",
        filename: "Chromecast_Promo.mp4",
        size: 15728640,
        duration: 15,
        isVideo: true
      });
      setAnalytics(MOCK_DEMO_ANALYTICS);
      
      // Beautiful public sample video
      setFileUrl("https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4");
      setView("WORKSPACE");
    }, 1200);
  };

  const handleBackToLanding = () => {
    // Revoke object URL to prevent memory leaks
    if (fileUrl && fileUrl.startsWith("blob:")) {
      URL.revokeObjectURL(fileUrl);
    }
    setFileUrl("");
    setSubtitles([]);
    setFileMeta({});
    setAnalytics({});
    setFile(null);
    setView("LANDING");
  };

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "var(--bg-main)", color: "var(--text-main)" }}>
      {view === "LANDING" && (
        <LandingPage 
          onFileSelected={handleFileSelected} 
          onTryDemo={handleTryDemo} 
        />
      )}

      {view === "PROCESSING" && (
        <ProcessingScreen 
          file={file} 
          duration={duration} 
          uploadProgress={uploadProgress} 
          onCancel={handleCancelUpload}
        />
      )}

      {view === "WORKSPACE" && (
        <Workspace 
          fileUrl={fileUrl}
          fileMeta={fileMeta}
          subtitles={subtitles}
          setSubtitles={setSubtitles}
          analytics={analytics}
          onBack={handleBackToLanding}
          backendUrl={BACKEND_URL}
        />
      )}
    </div>
  );
}
