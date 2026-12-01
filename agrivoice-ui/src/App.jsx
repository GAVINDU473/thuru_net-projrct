import React, { useEffect, useState } from "react";
import VisionZonePanel from "./components/VisionZonePanel";
import BlockCodingIDE from "./components/BlockCodingIDE";

const API_BASE = "http://127.0.0.1:8000";

export default function App() {
  const [activeTab, setActiveTab] = useState("dashboard"); // "dashboard" | "vision" | "blocks"

  // Live PLC & Sensor Telemetry State
  const [plcOnline, setPlcOnline] = useState(false);
  const [telemetry, setTelemetry] = useState({
    temperature: 27.8,
    humidity: 66,
    light_lux: 42500,
    water_level: 78,
    growth_day: 24,
  });

  // 4-Channel Opto-Isolated Relay & Shade Servo State
  const [relays, setRelays] = useState({
    Y0_FAN: false,
    Y1_WATER: true,
    Y2_FERT: false,
    Y3_LIGHT: false,
  });
  const [servoAngle, setServoAngle] = useState(0);

  // Camera Vision Summary + Dual-Mode Scheduler State
  const [visionSummary, setVisionSummary] = useState({
    scanMode: "SCHEDULED",
    lastScanTime: "Not scanned yet",
    activeZones: 0,
    alertsCount: 0,
    latestDiagnosis: null,
  });

  // SDN & VoiceFlow State
  const [qosMode, setQosMode] = useState("MODBUS_PRIORITY");
  const [voiceCommand, setVoiceCommand] = useState("");
  const [voiceStatus, setVoiceStatus] = useState("VoiceFlow Ready (Sinhala / English)");
  const [fertRecommendation, setFertRecommendation] = useState(
    "Vegetative Stage: Standard EC (1.4 mS/cm) Albert's Solution - 4 min dosing"
  );
  const [activityLogs, setActivityLogs] = useState([
    "System initialized · 6-Tower Grow Tower layout active",
    "SDN QoS active: Modbus TCP (:502) prioritized over 6-camera traffic",
  ]);

  const appendLog = (msg) => {
    const time = new Date().toLocaleTimeString();
    setActivityLogs((prev) => [`[${time}] ${msg}`, ...prev.slice(0, 19)]);
  };

  // Poll Backend PLC Status + 6-Tower Vision Summary every 5s
  useEffect(() => {
    const syncSystem = async () => {
      try {
        const [plcRes, visRes, modeRes] = await Promise.allSettled([
          fetch(`${API_BASE}/api/v1/plc/status`),
          fetch(`${API_BASE}/api/v1/vision/zones`),
          fetch(`${API_BASE}/api/v1/vision/mode`),
        ]);

        if (plcRes.status === "fulfilled" && plcRes.value.ok) {
          const data = await plcRes.value.json();
          setPlcOnline(Boolean(data.online));
          setTelemetry((prev) => ({
            ...prev,
            temperature: data.temperature ?? prev.temperature,
            light_lux: data.light_lux ?? prev.light_lux,
            water_level: data.water_level ?? prev.water_level,
          }));
          if (data.relays) setRelays(data.relays);
          if (typeof data.servo_angle === "number") setServoAngle(data.servo_angle);
        } else {
          setPlcOnline(false);
        }

        let modeVal = visionSummary.scanMode;
        let lastScan = visionSummary.lastScanTime;
        if (modeRes.status === "fulfilled" && modeRes.value.ok) {
          const mData = await modeRes.value.json();
          modeVal = mData.mode || modeVal;
          lastScan = mData.last_scan_time || lastScan;
        }

        if (visRes.status === "fulfilled" && visRes.value.ok) {
          const vData = await visRes.value.json();
          const zoneEntries = Object.values(vData.zones || {});
          const analyzed = zoneEntries.filter((z) => z.diagnosis);
          const alerts = analyzed.filter((z) => z.diagnosis && !z.diagnosis.is_healthy);
          const latest = analyzed.length > 0 ? analyzed[analyzed.length - 1] : null;

          if (latest?.diagnosis?.estimated_age_days > 0) {
            setTelemetry((prev) => ({
              ...prev,
              growth_day: latest.diagnosis.estimated_age_days,
            }));
          }

          setVisionSummary({
            scanMode: modeVal,
            lastScanTime: lastScan,
            activeZones: analyzed.length,
            alertsCount: alerts.length,
            latestDiagnosis: latest,
          });
        }
      } catch {
        setPlcOnline(false);
      }
    };

    syncSystem();
    const id = setInterval(syncSystem, 5000);
    return () => clearInterval(id);
  }, []);

  const relayIndexMap = { Y0_FAN: 0, Y1_WATER: 1, Y2_FERT: 2, Y3_LIGHT: 3 };

  const handleToggleRelay = async (key) => {
    const nextState = !relays[key];
    setRelays((prev) => ({ ...prev, [key]: nextState }));
    appendLog(`${key} set to ${nextState ? "ON" : "OFF"}`);

    try {
      await fetch(`${API_BASE}/api/v1/plc/relay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: relayIndexMap[key], state: nextState }),
      });
    } catch {
      // Simulated UI toggle when backend is offline
    }
  };

  const handleServoChange = async (angle) => {
    setServoAngle(angle);
    appendLog(`Shade Net Servo moved to ${angle}°`);
    try {
      await fetch(`${API_BASE}/api/v1/plc/servo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ angle }),
      });
    } catch {
      // ignore offline
    }
  };

  const handleCalculateFertigation = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/ai/fertigation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          temperature: Number(telemetry.temperature),
          humidity: Number(telemetry.humidity),
          light_lux: Number(telemetry.light_lux),
          water_level: Number(telemetry.water_level),
          growth_day: Number(telemetry.growth_day),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setFertRecommendation(data.recommendation);
        appendLog(`NPK Fertigation calculated for Day ${telemetry.growth_day}`);
        return;
      }
    } catch {
      // fallback
    }
    setFertRecommendation(`Day ${telemetry.growth_day} Albert's Solution schedule updated.`);
  };

  const handleQuickScanAll = async () => {
    appendLog("Triggered 6-Tower ESP32-CAM scan...");
    try {
      const res = await fetch(`${API_BASE}/api/v1/vision/scan-all`, { method: "POST" });
      if (res.ok) {
        appendLog("6-Tower vision scan request completed.");
      }
    } catch {
      appendLog("Vision scan request sent (check ESP32-CAM Wi-Fi nodes).");
    }
    setActiveTab("vision");
  };

  const processVoiceOrCommand = (rawText) => {
    const cmd = rawText.trim().toLowerCase();
    if (!cmd) return;

    if (cmd.includes("fan") || cmd.includes("පංකා") || cmd.includes("cool")) {
      const turnOff = cmd.includes("off") || cmd.includes("නවත්ත") || cmd.includes("stop");
      setRelays((prev) => ({ ...prev, Y0_FAN: !turnOff }));
      setVoiceStatus(`Executed: Cooling Fan (Y0) ${turnOff ? "OFF" : "ON"}`);
      appendLog(`VoiceFlow: Cooling Fan (Y0) ${turnOff ? "OFF" : "ON"}`);
    } else if (cmd.includes("water") || cmd.includes("pump") || cmd.includes("වතුර") || cmd.includes("ජල")) {
      const turnOff = cmd.includes("off") || cmd.includes("නවත්ත") || cmd.includes("stop");
      setRelays((prev) => ({ ...prev, Y1_WATER: !turnOff }));
      setVoiceStatus(`Executed: Water Pump (Y1) ${turnOff ? "OFF" : "ON"}`);
      appendLog(`VoiceFlow: Water Pump (Y1) ${turnOff ? "OFF" : "ON"}`);
    } else if (cmd.includes("fert") || cmd.includes("පොහොර") || cmd.includes("albert")) {
      const turnOff = cmd.includes("off") || cmd.includes("නවත්ත");
      setRelays((prev) => ({ ...prev, Y2_FERT: !turnOff }));
      setVoiceStatus(`Executed: Fertilizer Pump (Y2) ${turnOff ? "OFF" : "ON"}`);
      appendLog(`VoiceFlow: Fertilizer Pump (Y2) ${turnOff ? "OFF" : "ON"}`);
    } else if (cmd.includes("shade") || cmd.includes("දැල") || cmd.includes("close") || cmd.includes("open")) {
      const closeShade = cmd.includes("close") || cmd.includes("වහ") || cmd.includes("90");
      handleServoChange(closeShade ? 90 : 0);
      setVoiceStatus(`Executed: Shade Net ${closeShade ? "Closed (90°)" : "Opened (0°)"}`);
    } else if (cmd.includes("block") || cmd.includes("studio") || cmd.includes("කේත")) {
      setActiveTab("blocks");
      setVoiceStatus("Opened full-page Block Studio IDE");
    } else if (cmd.includes("scan") || cmd.includes("cam") || cmd.includes("කැමරා")) {
      handleQuickScanAll();
      setVoiceStatus("Scanning 6-Tower AI Vision Cams...");
    } else {
      setVoiceStatus(`Command received: "${rawText}"`);
      appendLog(`VoiceFlow note: "${rawText}"`);
    }
    setVoiceCommand("");
  };

  const handleBrowserMic = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceStatus("Browser speech API unavailable — type a command below.");
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = "si-LK";
    rec.onstart = () => setVoiceStatus("Listening... Speak now");
    rec.onresult = (e) => {
      const transcript = e.results[0][0].transcript;
      processVoiceOrCommand(transcript);
    };
    rec.onerror = () => setVoiceStatus("Could not capture voice — type command below.");
    rec.start();
  };

  const latestDiag = visionSummary.latestDiagnosis?.diagnosis;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navigation Bar */}
      <header className="h-[52px] bg-slate-900 border-b border-slate-800 px-5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center font-black text-white text-sm">
            AV
          </div>
          <div>
            <div className="text-sm font-bold leading-tight text-white">
              Agri-SDN VoiceFlow PLC
            </div>
            <div className="text-[10px] text-emerald-400">
              6-Tower Hydroponic · Micro-PLC · AI Vision · Block IDE
            </div>
          </div>
        </div>

        {/* Main 3 Tabs */}
        <nav className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
          <button
            onClick={() => setActiveTab("dashboard")}
            className={`px-4 py-1.5 rounded-lg font-semibold transition ${
              activeTab === "dashboard"
                ? "bg-emerald-600 text-white shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Dashboard
          </button>
          <button
            onClick={() => setActiveTab("vision")}
            className={`px-4 py-1.5 rounded-lg font-semibold transition ${
              activeTab === "vision"
                ? "bg-cyan-600 text-white shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            AI Vision Cams (6)
          </button>
          <button
            onClick={() => setActiveTab("blocks")}
            className={`px-4 py-1.5 rounded-lg font-semibold transition ${
              activeTab === "blocks"
                ? "bg-sky-500 text-white shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Block Studio
          </button>
        </nav>

        <div className="hidden md:flex items-center gap-2 text-xs">
          <span
            className={`w-2 h-2 rounded-full ${
              plcOnline ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
            }`}
          />
          <span className="text-slate-300">
            {plcOnline ? "PLC Online (Modbus :502)" : "Standby / Sim Mode"}
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0">
        {activeTab === "dashboard" && (
          <div className="p-6 max-w-7xl mx-auto space-y-6">
            {/* 4 Live Sensor & Crop Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                <div className="text-xs text-slate-400">Temperature (X0 · DS18B20)</div>
                <div className="text-3xl font-black text-amber-300 mt-1">
                  {telemetry.temperature}°C
                </div>
                <div className="text-[11px] text-emerald-400 mt-1">
                  Reservoir &amp; Greenhouse Probe
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                <div className="text-xs text-slate-400">Light Intensity (AI0 · LDR)</div>
                <div className="text-3xl font-black text-yellow-300 mt-1">
                  {Number(telemetry.light_lux).toLocaleString()} lx
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Auto Shade Trigger &gt; 45,000 lx
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                <div className="text-xs text-slate-400">Water / Tank Level (AI1)</div>
                <div className="text-3xl font-black text-cyan-300 mt-1">
                  {telemetry.water_level}%
                </div>
                <div className="text-[11px] text-emerald-400 mt-1">
                  Pump Dry-Run Protection Active
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                <div className="text-xs text-slate-400">Grow Tower Crop Age</div>
                <div className="text-2xl font-black text-emerald-400 mt-1">
                  Day {telemetry.growth_day} · Lettuce
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  6 Towers · {latestDiag ? latestDiag.growth_stage : "Harvest ~Day 35–40"}
                </div>
              </div>
            </div>

            {/* 6-Tower AI Vision & Scheduler Summary Strip */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-cyan-400">
                    6-Tower ESP32-CAM Vision Status
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-800 text-slate-200 border border-slate-700">
                    Mode: {visionSummary.scanMode}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                      visionSummary.alertsCount > 0
                        ? "bg-red-500/20 text-red-300 border border-red-500/40"
                        : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    }`}
                  >
                    {visionSummary.alertsCount > 0
                      ? `${visionSummary.alertsCount} Zone Alert(s)`
                      : "All Scanned Zones Healthy"}
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  {latestDiag ? (
                    <>
                      Latest ({visionSummary.latestDiagnosis.zone_id}):{" "}
                      <strong className="text-amber-300">{latestDiag.disease_or_deficiency}</strong> —{" "}
                      {latestDiag.treatment_sinhala}
                    </>
                  ) : (
                    <>
                      Last Scan: <strong>{visionSummary.lastScanTime}</strong> · Open AI Vision Cams
                      to scan ESP32-CAMs or upload a leaf test photo.
                    </>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={handleQuickScanAll}
                  className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white"
                >
                  Scan 6 Cams
                </button>
                <button
                  onClick={() => setActiveTab("vision")}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                >
                  View Grid →
                </button>
              </div>
            </div>

            {/* Relays + Shade Servo + VoiceFlow */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* 4-Channel Relays (Y0-Y3) */}
              <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-white">
                    Micro-PLC Relays (PCF8574 I2C · Y0–Y3)
                  </h2>
                  <span className="text-xs text-slate-400">Synced with 2.4" TFT &amp; LEDs</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    {
                      key: "Y0_FAN",
                      title: "Y0 · Cooling Fan",
                      sub: "Tip Burn, Heat & Humidity Control",
                    },
                    {
                      key: "Y1_WATER",
                      title: "Y1 · Tower Water Pump",
                      sub: "Grow Tower Cyclic Irrigation",
                    },
                    {
                      key: "Y2_FERT",
                      title: "Y2 · Albert's NPK Pump",
                      sub: "Growth-Stage Fertigation",
                    },
                    {
                      key: "Y3_LIGHT",
                      title: "Y3 · Aux / Grow Light",
                      sub: "Spare / Aeration Channel",
                    },
                  ].map((r) => {
                    const isOn = Boolean(relays[r.key]);
                    return (
                      <button
                        key={r.key}
                        onClick={() => handleToggleRelay(r.key)}
                        className={`p-4 rounded-xl border text-left transition flex items-center justify-between ${
                          isOn
                            ? "bg-emerald-950/50 border-emerald-500/70"
                            : "bg-slate-950 border-slate-800 hover:border-slate-700"
                        }`}
                      >
                        <div>
                          <div className="font-bold text-sm text-white">{r.title}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{r.sub}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-3 h-3 rounded-full ${
                              isOn ? "bg-emerald-400 shadow-[0_0_10px_#34d399]" : "bg-slate-700"
                            }`}
                          />
                          <span
                            className={`text-xs font-bold ${
                              isOn ? "text-emerald-300" : "text-slate-500"
                            }`}
                          >
                            {isOn ? "ON" : "OFF"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Shade Net Servo Control */}
                <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-white">
                      Shade Net Servo (GPIO 27) — Current: {servoAngle}°
                    </div>
                    <div className="text-xs text-slate-400">
                      Prevents midday bolting &amp; scorching in 6-Tower greenhouse
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {[0, 45, 90].map((deg) => (
                      <button
                        key={deg}
                        onClick={() => handleServoChange(deg)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                          servoAngle === deg
                            ? "bg-amber-600 border-amber-400 text-white"
                            : "bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        {deg}° {deg === 0 ? "(Open)" : deg === 90 ? "(Closed)" : "(Half)"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* VoiceFlow & Quick Navigation */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-white">VoiceFlow Control</h2>
                    <button
                      onClick={handleBrowserMic}
                      className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                    >
                      🎤 Speak
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      processVoiceOrCommand(voiceCommand);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      value={voiceCommand}
                      onChange={(e) => setVoiceCommand(e.target.value)}
                      placeholder='e.g. "fan on", "water off", "shade close"'
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                    >
                      Send
                    </button>
                  </form>

                  <div className="text-xs text-cyan-300 bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                    {voiceStatus}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800 grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setActiveTab("vision")}
                    className="py-2.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-300 text-xs font-bold"
                  >
                    AI Vision Cams (6) →
                  </button>
                  <button
                    onClick={() => setActiveTab("blocks")}
                    className="py-2.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 text-xs font-bold"
                  >
                    Block Studio IDE →
                  </button>
                </div>
              </div>
            </div>

            {/* SDN QoS + Fertigation NPK + Activity Logs */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* SDN Network QoS */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">SDN Traffic &amp; QoS Policy</h3>
                <p className="text-xs text-slate-400">
                  Prioritizes real-time Modbus TCP control over 6-camera JPEG uploads.
                </p>
                <div className="flex flex-col gap-2 text-xs">
                  {[
                    { id: "MODBUS_PRIORITY", label: "High QoS: Modbus Control > Cams" },
                    { id: "VISION_BURST", label: "Scan Mode: 6-Cam Burst Upload" },
                    { id: "LOW_BANDWIDTH", label: "Eco Mode: Throttled Telemetry" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      onClick={() => {
                        setQosMode(m.id);
                        appendLog(`SDN Policy switched to ${m.label}`);
                      }}
                      className={`p-2.5 rounded-xl border text-left font-semibold transition ${
                        qosMode === m.id
                          ? "bg-emerald-950/60 border-emerald-500 text-emerald-300"
                          : "bg-slate-950 border-slate-800 text-slate-400"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* NPK Fertigation Advisor */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Smart Fertigation (NPK / EC)</h3>
                <div className="flex items-center gap-3 text-xs">
                  <label className="flex-1">
                    <span className="text-slate-400 block mb-1">Crop Age (Days)</span>
                    <input
                      type="number"
                      min="1"
                      max="90"
                      value={telemetry.growth_day}
                      onChange={(e) =>
                        setTelemetry((p) => ({ ...p, growth_day: Number(e.target.value) }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                    />
                  </label>
                  <button
                    onClick={handleCalculateFertigation}
                    className="mt-5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                  >
                    Calculate
                  </button>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-emerald-300 leading-relaxed">
                  {fertRecommendation}
                </div>
              </div>

              {/* Live Event Log */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">System Event Log</h3>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 font-mono text-[11px] space-y-1.5 h-36 overflow-y-auto">
                  {activityLogs.map((entry, idx) => (
                    <div key={idx} className="text-slate-300">
                      {entry}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "vision" && <VisionZonePanel />}

        {activeTab === "blocks" && <BlockCodingIDE />}
      </main>
    </div>
  );
}