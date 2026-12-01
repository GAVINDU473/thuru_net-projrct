import React, { useEffect, useState } from "react";

const API_BASE = "http://127.0.0.1:8000";

const DEFAULT_CAMERAS = [
  { id: "CAM1_T1_T3_Outer", label: "CAM 1 (Top-Left · T1 & T3)", pos: "Corner 45°" },
  { id: "CAM2_T2_T4_Outer", label: "CAM 2 (Top-Right · T2 & T4)", pos: "Corner 45°" },
  { id: "CAM3_T5_T3_Outer", label: "CAM 3 (Bottom-Left · T5 & T3)", pos: "Corner 45°" },
  { id: "CAM4_T6_T4_Outer", label: "CAM 4 (Bottom-Right · T6 & T4)", pos: "Corner 45°" },
  { id: "CAM5_Center_Top", label: "CAM 5 (Center Aisle Top)", pos: "Inner 360°" },
  { id: "CAM6_Center_Bot", label: "CAM 6 (Center Aisle Bottom)", pos: "Inner 360°" },
];

export default function VisionZonePanel() {
  const [zones, setZones] = useState({});
  const [scanMode, setScanMode] = useState("SCHEDULED");
  const [cropHint, setCropHint] = useState("Hydroponic Grow Tower Lettuce");
  const [lastScanTime, setLastScanTime] = useState("Not scanned yet");
  const [busyZone, setBusyZone] = useState(null);
  const [scanningAll, setScanningAll] = useState(false);
  const [banner, setBanner] = useState(null);

  const loadVisionState = async () => {
    try {
      const [zRes, mRes] = await Promise.all([
        fetch(`${API_BASE}/api/v1/vision/zones`),
        fetch(`${API_BASE}/api/v1/vision/mode`),
      ]);
      if (zRes.ok) {
        const zData = await zRes.json();
        setZones(zData.zones || {});
      }
      if (mRes.ok) {
        const mData = await mRes.json();
        setScanMode(mData.mode || "SCHEDULED");
        if (mData.last_scan_time) setLastScanTime(mData.last_scan_time);
      }
    } catch {
      // Backend offline fallback
    }
  };

  useEffect(() => {
    loadVisionState();
    const timer = setInterval(loadVisionState, 5000);
    return () => clearInterval(timer);
  }, []);

  const updateMode = async (newMode) => {
    setScanMode(newMode);
    setBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/v1/vision/mode`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: newMode,
          schedule_times: ["08:30", "16:30"],
          realtime_interval_sec: 20,
          crop_hint: cropHint,
        }),
      });
      if (!res.ok) throw new Error("Failed to update scheduler mode");
      setBanner({ type: "ok", text: `Scanner Mode changed to ${newMode}` });
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  };

  const handleScanAll = async () => {
    setScanningAll(true);
    setBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/v1/vision/scan-all`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Scan all failed");
      await loadVisionState();
      setBanner({ type: "ok", text: "All registered ESP32-CAM zones scanned." });
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    } finally {
      setScanningAll(false);
    }
  };

  const handleScanZone = async (zoneId) => {
    setBusyZone(zoneId);
    setBanner(null);
    try {
      const res = await fetch(
        `${API_BASE}/api/v1/vision/scan-now/${zoneId}?crop=${encodeURIComponent(cropHint)}`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Camera unreachable");
      await loadVisionState();
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    } finally {
      setBusyZone(null);
    }
  };

  const handleTestPhotoUpload = async (zoneId, file) => {
    if (!file) return;
    setBusyZone(zoneId);
    setBanner(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(
        `${API_BASE}/api/v1/vision/upload-file/${zoneId}?crop=${encodeURIComponent(cropHint)}`,
        { method: "POST", body: formData }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Upload failed");
      await loadVisionState();
      setBanner({ type: "ok", text: `Test photo analyzed for ${zoneId}` });
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    } finally {
      setBusyZone(null);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6 text-slate-100">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-emerald-400">
            6-Tower AI Vision Surveillance (ESP32-CAM Grid)
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Hybrid Edge OpenCV + Gemini Vision AI · Crop Age, Tip Burn, Bolting &amp; Disease Diagnosis
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span>
              Last Auto Scan: <strong className="text-slate-200">{lastScanTime}</strong>
            </span>
            <span>|</span>
            <label className="flex items-center gap-1.5">
              <span>Crop:</span>
              <select
                value={cropHint}
                onChange={(e) => setCropHint(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-md px-2 py-1 text-slate-200 text-xs"
              >
                <option value="Hydroponic Grow Tower Lettuce">Grow Tower Lettuce (සලාද කොළ)</option>
                <option value="Bell Pepper">Bell Pepper (මාළු මිරිස්)</option>
                <option value="Tomato">Tomato (තක්කාලි)</option>
                <option value="Strawberry">Strawberry (ස්ට්‍රෝබෙරි)</option>
              </select>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
            <button
              onClick={() => updateMode("SCHEDULED")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                scanMode === "SCHEDULED"
                  ? "bg-emerald-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              2x Daily (08:30 / 16:30)
            </button>
            <button
              onClick={() => updateMode("REALTIME")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                scanMode === "REALTIME"
                  ? "bg-amber-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Real-Time (20s)
            </button>
            <button
              onClick={() => updateMode("OFF")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                scanMode === "OFF"
                  ? "bg-slate-700 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Pause
            </button>
          </div>

          <button
            onClick={handleScanAll}
            disabled={scanningAll}
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-bold text-white shadow"
          >
            {scanningAll ? "Scanning 6 Cams..." : "Scan All 6 Cams"}
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-4 py-3 rounded-xl text-xs border ${
            banner.type === "ok"
              ? "bg-emerald-950/60 border-emerald-700 text-emerald-300"
              : "bg-red-950/60 border-red-700 text-red-300"
          }`}
        >
          {banner.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {DEFAULT_CAMERAS.map((cam) => {
          const report = zones[cam.id];
          const diag = report?.diagnosis;
          const isAlert = diag && !diag.is_healthy;

          return (
            <div
              key={cam.id}
              className={`bg-slate-900 rounded-2xl border overflow-hidden flex flex-col ${
                isAlert ? "border-red-500/70 shadow-lg shadow-red-950/30" : "border-slate-800"
              }`}
            >
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950/50">
                <div>
                  <h3 className="text-sm font-bold text-slate-100">{cam.label}</h3>
                  <span className="text-[11px] text-slate-400">{cam.pos}</span>
                </div>
                {diag ? (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      diag.is_healthy
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : "bg-red-500/20 text-red-300 border border-red-500/40"
                    }`}
                  >
                    {diag.is_healthy ? "HEALTHY" : `ALERT ${diag.severity_percent}%`}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[11px] bg-slate-800 text-slate-400">
                    STANDBY
                  </span>
                )}
              </div>

              <div className="relative h-44 bg-slate-950 flex items-center justify-center overflow-hidden">
                {report?.image_url ? (
                  <img
                    src={`${API_BASE}${report.image_url}`}
                    alt={cam.id}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center px-4">
                    <div className="text-slate-600 text-xs">No snapshot captured yet</div>
                    <div className="text-slate-500 text-[11px] mt-1">
                      ESP32-CAM සම්බන්ධ කර Scan ඔබන්න හෝ Test Photo එකක් Upload කරන්න
                    </div>
                  </div>
                )}
                {report?.timestamp && (
                  <span className="absolute bottom-2 right-2 bg-black/70 text-[10px] px-2 py-0.5 rounded text-slate-200">
                    {report.timestamp}
                  </span>
                )}
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                {diag ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
                        <div className="text-slate-400 text-[10px]">Growth &amp; Age</div>
                        <div className="font-bold text-cyan-300">
                          {diag.growth_stage} · Day {diag.estimated_age_days}
                        </div>
                      </div>
                      <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
                        <div className="text-slate-400 text-[10px]">Condition</div>
                        <div
                          className="font-bold text-amber-300 truncate"
                          title={diag.disease_or_deficiency}
                        >
                          {diag.disease_or_deficiency}
                        </div>
                      </div>
                    </div>

                    <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800 text-xs text-slate-200 leading-relaxed">
                      <span className="text-emerald-400 font-semibold block text-[11px] mb-0.5">
                        AI නිර්දේශය:
                      </span>
                      {diag.treatment_sinhala}
                    </div>

                    <div className="text-[11px] text-slate-400 flex items-center justify-between">
                      <span>
                        PLC: <strong className="text-slate-200">{report.plc_feedback}</strong>
                      </span>
                      <span
                        className="text-slate-500 truncate max-w-[140px]"
                        title={report.engine}
                      >
                        {report.engine}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">
                    {report?.reason || "Waiting for first ESP32-CAM scan or uploaded leaf image."}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-800 flex items-center gap-2">
                  <button
                    onClick={() => handleScanZone(cam.id)}
                    disabled={busyZone === cam.id}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white"
                  >
                    {busyZone === cam.id ? "Scanning..." : "Scan CAM"}
                  </button>
                  <label className="flex-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 text-center cursor-pointer">
                    Test Photo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        handleTestPhotoUpload(cam.id, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}