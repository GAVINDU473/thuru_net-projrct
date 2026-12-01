import React, { useState, useEffect } from 'react';
import {
  Mic, MicOff, Send, Plus, Cpu, Wifi, WifiOff, Thermometer, Sun,
  Droplets, RefreshCw, CheckCircle2, Layers, Sprout, Terminal,
  Server, Trash2, Lock, User, LogOut, ShieldCheck, Power, AlertCircle,
  Activity, FlaskConical, CheckSquare, Square
} from 'lucide-react';

const API_BASE = 'http://127.0.0.1:8000';

export default function App() {
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('agrivoice_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ username: '', password: '', full_name: '' });
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [greenhouses, setGreenhouses] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loadingFleet, setLoadingFleet] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  // Real-time Sensor & Equipment Diagnostics
  const [hwStatus, setHwStatus] = useState({
    online: false,
    message: 'Scanning Modbus TCP network...',
    sensor_diagnostics: [
      { key: 'Temperature', name: 'DS18B20 Temp Probe', pin: 'X0 (GPIO 4)', working: false, value: null, unit: '°C' },
      { key: 'Light', name: 'LDR Light Sensor', pin: 'AI0 (GPIO 34)', working: false, value: null, unit: 'Lux' },
      { key: 'Soil Moisture', name: 'Soil Moisture Probe', pin: 'AI1 (GPIO 35)', working: false, value: null, unit: '%' }
    ],
    equipment_diagnostics: [
      { key: 'fan', name: 'Cooling Fan (Relay Y0)', pin: 'GPIO 26', working: false, active: false },
      { key: 'pump', name: 'Water Pump (Relay Y1)', pin: 'GPIO 33', working: false, active: false },
      { key: 'fert', name: 'Fertilizer Dosing Pump (Relay Y2)', pin: 'GPIO 32', working: false, active: false },
      { key: 'shade', name: 'Shade Net Servo (HReg Y3)', pin: 'GPIO 27', working: false, active: false }
    ]
  });

  // Live Telemetry History for Real-Time Graph (Last 20 polls)
  const [telemetryHistory, setTelemetryHistory] = useState([]);

  // Add Greenhouse Modal (Includes Plant Count!)
  const [showAddModal, setShowAddModal] = useState(false);
  const [newGh, setNewGh] = useState({
    name: '',
    location: '',
    plc_ip: '192.168.1.101',
    slave_id: '0x01',
    crop: 'Bell Pepper',
    country: 'Sri Lanka',
    growth_day: 1,
    plant_count: 150
  });

  // Block Builder & Voice
  const [commandInput, setCommandInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [blockSensor, setBlockSensor] = useState('Temperature');
  const [blockOperator, setBlockOperator] = useState('>');
  const [blockThreshold, setBlockThreshold] = useState(28);
  const [blockDevice, setBlockDevice] = useState('Cooling fan');
  const [blockAction, setBlockAction] = useState('ON');

  const [packetsSent, setPacketsSent] = useState(0);
  const [packetLogs, setPacketLogs] = useState([]);

  const addLog = (msg) => {
    const ts = new Date().toTimeString().split(' ')[0];
    setPacketLogs(prev => [`[${ts}] ${msg}`, ...prev.slice(0, 11)]);
    setPacketsSent(p => p + 1);
  };

  const loadUserGreenhouses = async (username) => {
    setLoadingFleet(true);
    try {
      const res = await fetch(`${API_BASE}/api/greenhouses/${username}`);
      const data = await res.json();
      setGreenhouses(Array.isArray(data) ? data : []);
      if (Array.isArray(data) && data.length > 0 && !selectedId) {
        setSelectedId(data[0].id);
      }
    } catch {
      addLog('ERROR -> Cannot connect to FastAPI Backend (127.0.0.1:8000)');
    } finally {
      setLoadingFleet(false);
    }
  };

  useEffect(() => {
    if (currentUser?.username) loadUserGreenhouses(currentUser.username);
  }, [currentUser]);

  const activeGh = greenhouses.find(g => g.id === selectedId) || greenhouses[0] || null;

  // Poll Real Hardware & Record Graph Points
  const pollRealHardware = async (ghId) => {
    if (!ghId) return;
    try {
      const res = await fetch(`${API_BASE}/api/hardware/live/${ghId}`);
      const data = await res.json();
      setHwStatus(data);

      const ts = new Date().toTimeString().split(' ')[0].slice(0, 5);
      const tVal = data.sensor_diagnostics?.find(s => s.key === 'Temperature')?.value ?? null;
      const lVal = data.sensor_diagnostics?.find(s => s.key === 'Light')?.value ?? null;
      const sVal = data.sensor_diagnostics?.find(s => s.key === 'Soil Moisture')?.value ?? null;

      if (data.online && (tVal !== null || lVal !== null || sVal !== null)) {
        setTelemetryHistory(prev => [...prev.slice(-19), { time: ts, temp: tVal, light: lVal, soil: sVal }]);
        addLog(`LIVE TELEMETRY -> Temp:${tVal ?? '--'}°C | Soil:${sVal ?? '--'}% | Light:${lVal ?? '--'}lx`);
      }
    } catch {
      setHwStatus(prev => ({ ...prev, online: false, message: 'FastAPI Server unreachable' }));
    }
  };

  useEffect(() => {
    setTelemetryHistory([]);
    if (!activeGh) return;
    pollRealHardware(activeGh.id);
    const interval = setInterval(() => pollRealHardware(activeGh.id), 2500);
    return () => clearInterval(interval);
  }, [activeGh?.id]);

  const togglePhysicalRelay = async (device, nextVal) => {
    if (!activeGh || !hwStatus.online) return;
    const payload =
      device === 'fan' ? { fan_on: nextVal } :
      device === 'pump' ? { pump_on: nextVal } :
      device === 'fert' ? { fert_on: nextVal } :
      { shade_closed: nextVal };

    const res = await fetch(`${API_BASE}/api/hardware/manual/${activeGh.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      const updated = await res.json();
      setHwStatus(updated);
      addLog(`EQUIPMENT SWITCH -> ${device.toUpperCase()} set to ${nextVal ? 'ON/ACTIVE' : 'OFF/IDLE'}`);
    }
  };

  const toggleFertilizerApplied = async (applied) => {
    if (!activeGh) return;
    const res = await fetch(`${API_BASE}/api/greenhouses/${activeGh.id}/fertilizer-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applied })
    });
    if (res.ok) {
      const updatedGh = await res.json();
      setGreenhouses(prev => prev.map(g => (g.id === updatedGh.id ? updatedGh : g)));
      addLog(`FERTILIZER LOG -> Marked as ${applied ? 'APPLIED' : 'PENDING'} for ${updatedGh.name}`);
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Authentication failed');
      localStorage.setItem('agrivoice_user', JSON.stringify(data));
      setCurrentUser(data);
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('agrivoice_user');
    setCurrentUser(null);
    setGreenhouses([]);
    setSelectedId(null);
  };

  const handleCreateGreenhouse = async (e) => {
    e.preventDefault();
    setAiLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/greenhouses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...newGh,
          owner_username: currentUser.username,
          growth_day: Number(newGh.growth_day),
          plant_count: Number(newGh.plant_count)
        })
      });
      const createdGh = await res.json();
      setGreenhouses(prev => [...prev, createdGh]);
      setSelectedId(createdGh.id);
      setShowAddModal(false);
      addLog(`PROVISIONED -> ${createdGh.name} (${createdGh.plant_count} plants)`);
    } finally {
      setAiLoading(false);
    }
  };

  const handleDeleteGreenhouse = async (id, e) => {
    e.stopPropagation();
    await fetch(`${API_BASE}/api/greenhouses/${id}`, { method: 'DELETE' });
    const updated = greenhouses.filter(g => g.id !== id);
    setGreenhouses(updated);
    if (selectedId === id) setSelectedId(updated[0]?.id || null);
  };

  const runAutonomousAI = async (customCrop, customCountry, customDay, customPlants) => {
    if (!activeGh) return;
    setAiLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/ai/predict-profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          greenhouse_id: activeGh.id,
          crop: customCrop ?? activeGh.crop,
          country: customCountry ?? activeGh.country,
          growth_day: Number(customDay ?? activeGh.growth_day),
          plant_count: Number(customPlants ?? activeGh.plant_count)
        })
      });
      const updatedGh = await res.json();
      setGreenhouses(prev => prev.map(g => (g.id === updatedGh.id ? updatedGh : g)));
      addLog(`AI & A/L AGRI SYNC -> Recalculated climate & NPK fertilizer for ${updatedGh.plant_count} plants`);
    } finally {
      setAiLoading(false);
    }
  };

  const saveRuleToDb = async (ruleObj) => {
    if (!activeGh) return;
    const res = await fetch(`${API_BASE}/api/rules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ greenhouse_id: activeGh.id, ...ruleObj })
    });
    const savedRule = await res.json();
    setGreenhouses(prev =>
      prev.map(g => (g.id === activeGh.id ? { ...g, rules: [...(g.rules || []), savedRule] } : g))
    );
  };

  const handleNaturalCommand = (text) => {
    const cmd = text.trim();
    if (!cmd || !activeGh) return;
    const lower = cmd.toLowerCase();
    const numMatch = lower.match(/(\d+(\.\d+)?)/);
    const numVal = numMatch ? parseFloat(numMatch[1]) : 29.0;

    const isFert = lower.includes('pohora') || lower.includes('fertilizer');
    const isSoil = lower.includes('soil') || lower.includes('wathura') || lower.includes('moisture') || lower.includes('pump');
    const isLight = lower.includes('light') || lower.includes('eliya') || lower.includes('sun');
    const isShade = lower.includes('net') || lower.includes('shade') || lower.includes('dala');

    saveRuleToDb({
      source: 'Voice/Text Rule',
      sensor: isSoil ? 'Soil Moisture' : (isLight ? 'Light' : 'Temperature'),
      operator: lower.includes('adu') || lower.includes('low') || lower.includes('<') ? '<' : '>',
      threshold: isSoil ? (numVal <= 100 ? numVal : 35) : (isLight ? (numVal > 100 ? numVal : 35000) : numVal),
      unit: isSoil ? '%' : (isLight ? 'Lux' : '°C'),
      device: isFert ? 'Fertilizer pump' : (isSoil ? 'Water pump' : (isShade ? 'Shade net' : 'Cooling fan')),
      action: lower.includes('off') || lower.includes('wahanna') || lower.includes('close')
        ? (isShade ? 'CLOSE' : 'OFF')
        : (isShade ? 'OPEN' : 'ON'),
      qos: 'HIGH'
    });
    setCommandInput('');
  };

  const startVoiceInput = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    setIsListening(true);
    recognition.onresult = (e) => {
      const transcript = e.results[0][0].transcript;
      setCommandInput(transcript);
      handleNaturalCommand(transcript);
      setIsListening(false);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  const handleDeleteRule = async (ruleId) => {
    await fetch(`${API_BASE}/api/rules/${ruleId}`, { method: 'DELETE' });
    setGreenhouses(prev =>
      prev.map(g => (g.id === activeGh.id ? { ...g, rules: (g.rules || []).filter(r => r.id !== ruleId) } : g))
    );
  };

  const handleBlockSensorChange = (sensor) => {
    setBlockSensor(sensor);
    if (sensor === 'Soil Moisture') {
      setBlockOperator('<');
      setBlockThreshold(30);
      setBlockDevice('Water pump');
      setBlockAction('ON');
    } else if (sensor === 'Light') {
      setBlockOperator('>');
      setBlockThreshold(30000);
      setBlockDevice('Shade net');
      setBlockAction('CLOSE');
    } else {
      setBlockOperator('>');
      setBlockThreshold(28);
      setBlockDevice('Cooling fan');
      setBlockAction('ON');
    }
  };

  const handleBlockDeviceChange = (device) => {
    setBlockDevice(device);
    setBlockAction(device === 'Shade net' ? 'CLOSE' : 'ON');
  };

  // Helper to build SVG polyline points for Real-Time Graph
  const buildPolyline = (key, maxVal) => {
    if (telemetryHistory.length < 2) return '';
    return telemetryHistory
      .map((pt, idx) => {
        const val = pt[key];
        if (val === null || val === undefined) return null;
        const x = (idx / (telemetryHistory.length - 1)) * 460 + 20;
        const y = 130 - Math.min(1, Math.max(0, val / maxVal)) * 110;
        return `${x},${y}`;
      })
      .filter(Boolean)
      .join(' ');
  };

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl">
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold uppercase tracking-wider mb-2">
            <ShieldCheck className="w-4 h-4" /> Real-World Industrial PLC & A/L Agronomic System
          </div>
          <h1 className="text-2xl font-bold bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
            AgriVoice Production Login
          </h1>
          <div className="flex bg-slate-950 p-1 rounded-xl mt-6 border border-slate-800">
            <button type="button" onClick={() => setAuthMode('login')} className={`flex-1 py-2 text-xs font-bold rounded-lg ${authMode === 'login' ? 'bg-emerald-600 text-white' : 'text-slate-400'}`}>
              Owner Login
            </button>
            <button type="button" onClick={() => setAuthMode('register')} className={`flex-1 py-2 text-xs font-bold rounded-lg ${authMode === 'register' ? 'bg-emerald-600 text-white' : 'text-slate-400'}`}>
              Create Account
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
            {authMode === 'register' && (
              <div>
                <label className="text-xs text-slate-400 block mb-1">Full Name</label>
                <input type="text" required value={authForm.full_name} onChange={(e) => setAuthForm({ ...authForm, full_name: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm" />
              </div>
            )}
            <div>
              <label className="text-xs text-slate-400 block mb-1">Username</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input type="text" required value={authForm.username} onChange={(e) => setAuthForm({ ...authForm, username: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-10 pr-3.5 py-2.5 text-sm" />
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input type="password" required value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-10 pr-3.5 py-2.5 text-sm" />
              </div>
            </div>
            {authError && <div className="text-xs text-rose-400 bg-rose-950/40 border border-rose-800/50 rounded-xl p-3">{authError}</div>}
            <button type="submit" disabled={authLoading} className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-xl">
              {authLoading ? 'Signing in...' : authMode === 'login' ? 'Sign In' : 'Register & Enter'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const fertPlan = activeGh?.fertilizer_plan;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans p-4 md:p-6">
      {/* HEADER */}
      <header className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="px-2.5 py-1 text-xs font-bold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 rounded-full">
              Real-Time Telemetry + A/L Agri NPK Engine
            </span>
            <span className="text-xs text-slate-400">Operator: <strong className="text-slate-200">{currentUser.full_name}</strong></span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold mt-2 bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 bg-clip-text text-transparent">
            AgriVoice: Smart Greenhouse Network
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <button onClick={() => setShowAddModal(true)} className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-4 py-2.5 rounded-xl">
            <Plus className="w-4 h-4" /> Add New Greenhouse
          </button>
          <button onClick={handleLogout} className="flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 px-3.5 py-2.5 rounded-xl text-xs font-semibold">
            <LogOut className="w-4 h-4 text-rose-400" /> Logout
          </button>
        </div>
      </header>

      {!loadingFleet && greenhouses.length === 0 ? (
        <div className="max-w-xl mx-auto mt-16 bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center">
          <Sprout className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
          <h2 className="text-xl font-bold">No Physical Greenhouses Registered</h2>
          <p className="text-sm text-slate-400 mt-2">Add your greenhouse with your Plant Count (පැළ ගණන) and ESP32 PLC IP address.</p>
          <button onClick={() => setShowAddModal(true)} className="mt-6 inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-6 py-3 rounded-xl">
            <Plus className="w-5 h-5" /> Add Your First Greenhouse
          </button>
        </div>
      ) : (
        <>
          {/* REGISTERED GREENHOUSE NODES */}
          <section className="max-w-7xl mx-auto mt-6">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-400" /> Registered Greenhouse Nodes ({greenhouses.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {greenhouses.map(gh => {
                const isSelected = activeGh && gh.id === activeGh.id;
                return (
                  <div
                    key={gh.id}
                    onClick={() => setSelectedId(gh.id)}
                    className={`cursor-pointer rounded-2xl p-4 border transition-all relative group ${
                      isSelected ? 'bg-slate-900 border-emerald-500 ring-1 ring-emerald-500/40' : 'bg-slate-900/40 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between pr-6">
                      <div>
                        <h3 className="font-bold text-slate-100">{gh.name}</h3>
                        <p className="text-xs text-slate-400 mt-0.5">{gh.location} • PLC: {gh.plc_ip}</p>
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                        gh.fertilizer_applied ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                      }`}>
                        {gh.fertilizer_applied ? 'FERTILIZED ✓' : 'FERTILIZER DUE'}
                      </span>
                    </div>
                    <button onClick={(e) => handleDeleteGreenhouse(gh.id, e)} className="absolute top-3.5 right-3 text-slate-600 hover:text-rose-400 opacity-0 group-hover:opacity-100">
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-teal-300">🌱 {gh.crop}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-emerald-300">🌿 {gh.plant_count} Plants</span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">Day {gh.growth_day}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {activeGh && (
            <main className="max-w-7xl mx-auto mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* LEFT 7 COLS: REAL-TIME GRAPH + A/L AGRI FERTILIZER + AI & RULES */}
              <div className="lg:col-span-7 space-y-6">
                
                {/* 1. REAL-TIME GREENHOUSE CONDITION GRAPH */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h2 className="font-bold text-lg flex items-center gap-2">
                      <Activity className="w-5 h-5 text-emerald-400" /> Live Greenhouse Microclimate Graph
                    </h2>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="flex items-center gap-1 text-amber-400"><span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Temp (°C)</span>
                      <span className="flex items-center gap-1 text-cyan-400"><span className="w-2.5 h-2.5 rounded-full bg-cyan-400" /> Soil Moisture (%)</span>
                      <span className="flex items-center gap-1 text-yellow-300"><span className="w-2.5 h-2.5 rounded-full bg-yellow-300" /> Light (Lux)</span>
                    </div>
                  </div>

                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                    {telemetryHistory.length < 2 ? (
                      <div className="h-36 flex flex-col items-center justify-center text-xs text-slate-400 text-center">
                        <span>{hwStatus.online ? 'Collecting live sensor samples for real-time curve...' : `Waiting for ESP32 PLC (${activeGh.plc_ip}) to stream live sensor graph...`}</span>
                      </div>
                    ) : (
                      <svg viewBox="0 0 500 145" className="w-full h-36 overflow-visible">
                        <line x1="20" y1="20" x2="480" y2="20" stroke="#1e293b" strokeDasharray="3 3" />
                        <line x1="20" y1="75" x2="480" y2="75" stroke="#1e293b" strokeDasharray="3 3" />
                        <line x1="20" y1="130" x2="480" y2="130" stroke="#334155" />
                        <polyline fill="none" stroke="#fbbf24" strokeWidth="2.5" points={buildPolyline('temp', 50)} />
                        <polyline fill="none" stroke="#22d3ee" strokeWidth="2.5" points={buildPolyline('soil', 100)} />
                        <polyline fill="none" stroke="#fde047" strokeWidth="2" points={buildPolyline('light', 60000)} />
                      </svg>
                    )}
                  </div>
                </div>

                {/* 2. SRI LANKA A/L AGRICULTURE NPK FERTILIZER ENGINE */}
                {fertPlan && (
                  <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                      <div className="flex items-center gap-2">
                        <FlaskConical className="w-5 h-5 text-emerald-400" />
                        <div>
                          <h2 className="font-bold text-lg">A/L Agriculture NPK Fertilizer Calculator</h2>
                          <p className="text-xs text-slate-400">{fertPlan.stage}</p>
                        </div>
                      </div>

                      <button
                        onClick={() => toggleFertilizerApplied(!activeGh.fertilizer_applied)}
                        className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                          activeGh.fertilizer_applied
                            ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500'
                            : 'bg-amber-600/20 text-amber-300 border-amber-500 animate-pulse'
                        }`}
                      >
                        {activeGh.fertilizer_applied ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                        {activeGh.fertilizer_applied
                          ? `පොහොර දමා ඇත (${activeGh.last_fertilized_date || 'Today'})`
                          : 'පොහොර තවම දමා නැත — Mark Applied'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mt-4">
                      <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                        <div className="text-[11px] text-slate-400">පැළ ගණන (Plants)</div>
                        <input
                          type="number"
                          min="1"
                          value={activeGh.plant_count}
                          onChange={(e) => {
                            const cnt = Number(e.target.value);
                            setGreenhouses(prev => prev.map(g => g.id === activeGh.id ? { ...g, plant_count: cnt } : g));
                          }}
                          onBlur={() => runAutonomousAI(activeGh.crop, activeGh.country, activeGh.growth_day, activeGh.plant_count)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-base font-bold text-emerald-400 mt-1"
                        />
                      </div>

                      <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                        <div className="text-[11px] text-slate-400">නිර්දේශිත NPK</div>
                        <div className="text-xs font-bold text-cyan-300 mt-1.5">{fertPlan.npk_grade}</div>
                      </div>

                      <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                        <div className="text-[11px] text-slate-400">මුළු පොහොර ප්‍රමාණය</div>
                        <div className="text-xl font-bold text-amber-400 mt-1">{fertPlan.total_fertilizer_grams} g</div>
                        <div className="text-[10px] text-slate-500">({fertPlan.grams_per_plant}g / පැළයකට)</div>
                      </div>

                      <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                        <div className="text-[11px] text-slate-400">දිය කළ යුතු ජලය</div>
                        <div className="text-xl font-bold text-teal-300 mt-1">{fertPlan.dissolve_water_liters} L</div>
                        <div className="text-[10px] text-slate-500">සෑම දින {fertPlan.interval_days} කට වරක්</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. AUTONOMOUS AGRONOMIC AI ENGINE */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                  <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-5 h-5 text-cyan-400" />
                      <h2 className="font-bold text-lg">Autonomous Agronomic AI Engine</h2>
                    </div>
                    <button onClick={() => runAutonomousAI()} disabled={aiLoading} className="flex items-center gap-1.5 text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 px-3 py-1.5 rounded-lg">
                      <RefreshCw className={`w-3.5 h-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
                      {aiLoading ? 'Syncing...' : 'Sync AI & Fertilizer'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">Plant Culture</label>
                      <input type="text" value={activeGh.crop} onChange={(e) => setGreenhouses(prev => prev.map(g => g.id === activeGh.id ? { ...g, crop: e.target.value } : g))} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">Country / Climate</label>
                      <select value={activeGh.country} onChange={(e) => runAutonomousAI(activeGh.crop, e.target.value, activeGh.growth_day)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm">
                        <option value="Sri Lanka">Sri Lanka</option>
                        <option value="Japan">Japan</option>
                        <option value="Netherlands">Netherlands</option>
                        <option value="Iran">Iran</option>
                        <option value="Thailand">Thailand</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">Growth Day ({activeGh.growth_day})</label>
                      <input type="range" min="1" max="150" value={activeGh.growth_day} onChange={(e) => setGreenhouses(prev => prev.map(g => g.id === activeGh.id ? { ...g, growth_day: Number(e.target.value) } : g))} onMouseUp={() => runAutonomousAI()} className="w-full accent-emerald-500 mt-2" />
                    </div>
                  </div>
                </div>

                {/* 4. AUTOMATION RULES */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                  <h2 className="font-bold text-lg mb-3">Automation Rules (Voice, Text, or Block Builder)</h2>
                  <div className="flex gap-2">
                    <button onClick={startVoiceInput} className={`p-3 rounded-xl border ${isListening ? 'bg-rose-600 border-rose-400 animate-pulse' : 'bg-slate-800 border-slate-700'}`}>
                      {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5 text-emerald-400" />}
                    </button>
                    <input type="text" value={commandInput} onChange={(e) => setCommandInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleNaturalCommand(commandInput)} placeholder='e.g., "Soil moisture 30 adu nam water pump danna"' className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-4 text-sm" />
                    <button onClick={() => handleNaturalCommand(commandInput)} className="bg-emerald-600 hover:bg-emerald-500 px-4 rounded-xl font-semibold text-sm flex items-center gap-1.5">
                      <Send className="w-4 h-4" /> Save
                    </button>
                  </div>

                  <div className="mt-4 pt-4 border-t border-slate-800 flex flex-wrap items-center gap-2 bg-slate-950 p-3 rounded-xl">
                    <span className="text-xs font-bold text-emerald-400">WHEN</span>
                    <select value={blockSensor} onChange={(e) => handleBlockSensorChange(e.target.value)} className="bg-slate-800 text-xs rounded-lg px-2.5 py-1.5">
                      <option value="Temperature">Temperature</option>
                      <option value="Light">Light</option>
                      <option value="Soil Moisture">Soil Moisture</option>
                    </select>
                    <select value={blockOperator} onChange={(e) => setBlockOperator(e.target.value)} className="bg-slate-800 text-xs rounded-lg px-2.5 py-1.5">
                      <option value=">">&gt;</option>
                      <option value="<">&lt;</option>
                    </select>
                    <input type="number" value={blockThreshold} onChange={(e) => setBlockThreshold(e.target.value)} className="w-20 bg-slate-800 text-xs rounded-lg px-2.5 py-1.5" />
                    <span className="text-xs font-bold text-cyan-400">THEN</span>
                    <select value={blockDevice} onChange={(e) => handleBlockDeviceChange(e.target.value)} className="bg-slate-800 text-xs rounded-lg px-2.5 py-1.5">
                      <option value="Cooling fan">Cooling fan</option>
                      <option value="Water pump">Water pump</option>
                      <option value="Fertilizer pump">Fertilizer pump</option>
                      <option value="Shade net">Shade net</option>
                    </select>
                    <select value={blockAction} onChange={(e) => setBlockAction(e.target.value)} className="bg-slate-800 text-xs rounded-lg px-2.5 py-1.5">
                      {blockDevice === 'Shade net' ? (
                        <>
                          <option value="CLOSE">CLOSE</option>
                          <option value="OPEN">OPEN</option>
                        </>
                      ) : (
                        <>
                          <option value="ON">ON</option>
                          <option value="OFF">OFF</option>
                        </>
                      )}
                    </select>
                    <button onClick={() => saveRuleToDb({
                      source: 'Block Rule',
                      sensor: blockSensor,
                      operator: blockOperator,
                      threshold: Number(blockThreshold),
                      unit: blockSensor === 'Temperature' ? '°C' : (blockSensor === 'Soil Moisture' ? '%' : 'Lux'),
                      device: blockDevice,
                      action: blockAction,
                      qos: 'HIGH'
                    })} className="ml-auto bg-teal-600 hover:bg-teal-500 text-xs font-bold px-3 py-1.5 rounded-lg">
                      + Add Rule
                    </button>
                  </div>

                  <div className="mt-4 space-y-2">
                    {(activeGh.rules || []).map(rule => (
                      <div key={rule.id} className="flex items-center justify-between bg-slate-950 border border-slate-800 px-3.5 py-2.5 rounded-xl text-xs">
                        <div>
                          <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-semibold mr-2">{rule.source}</span>
                          When <strong>{rule.sensor}</strong> {rule.operator} <strong>{rule.threshold}{rule.unit}</strong> → <strong>{rule.device} {rule.action}</strong>
                        </div>
                        <button onClick={() => handleDeleteRule(rule.id)} className="text-slate-500 hover:text-rose-400"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* RIGHT 5 COLS: SENSOR & EQUIPMENT HEALTH DIAGNOSTICS */}
              <div className="lg:col-span-5 space-y-6">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="font-bold text-lg flex items-center gap-2">
                      <Server className="w-5 h-5 text-emerald-400" /> Sensor & Equipment Health
                    </h2>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                      hwStatus.online ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/40' : 'bg-rose-500/15 text-rose-400 border border-rose-500/40'
                    }`}>
                      {hwStatus.online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                      {hwStatus.online ? 'PLC ONLINE' : 'PLC OFFLINE'}
                    </span>
                  </div>

                  {/* SENSORS WORKING / NOT WORKING */}
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Sensors Status (වැඩ කරනවාද / නැද්ද)
                  </div>
                  <div className="space-y-2 mb-5">
                    {(hwStatus.sensor_diagnostics || []).map(s => (
                      <div key={s.key} className="flex items-center justify-between bg-slate-950 border border-slate-800 p-3 rounded-xl">
                        <div className="flex items-center gap-2.5">
                          <span className={`w-2.5 h-2.5 rounded-full ${s.working ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'}`} />
                          <div>
                            <div className="text-xs font-bold text-slate-200">{s.name}</div>
                            <div className="text-[10px] text-slate-500 font-mono">{s.pin}</div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold text-emerald-400">
                            {s.working && s.value !== null ? `${s.value} ${s.unit}` : '--'}
                          </div>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            s.working ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
                          }`}>
                            {s.working ? 'WORKING ✓' : 'NOT WORKING / UNWIRED'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* EQUIPMENT WORKING / ACTIVE STATUS */}
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Equipment & Relays Status (Fan, Pump, Fertilizer, Net)
                  </div>
                  <div className="space-y-2.5">
                    {(hwStatus.equipment_diagnostics || []).map(eq => (
                      <div key={eq.key} className="flex items-center justify-between bg-slate-950 border border-slate-800 p-3 rounded-xl">
                        <div>
                          <div className="text-xs font-bold flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${eq.working ? 'bg-emerald-400' : 'bg-rose-500'}`} />
                            {eq.name}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                            {eq.pin} • {eq.working ? (eq.active ? 'RUNNING (ON)' : 'READY (OFF)') : 'OFFLINE'}
                          </div>
                        </div>
                        <button
                          disabled={!hwStatus.online}
                          onClick={() => togglePhysicalRelay(eq.key, !eq.active)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 ${
                            eq.active ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" /> {eq.active ? 'Turn OFF' : 'Turn ON'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* MODBUS LOGS */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-2">
                    <h2 className="font-bold text-sm flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-emerald-400" /> Live Modbus TCP Hardware Bus
                    </h2>
                    <span className="text-xs text-slate-400">Polls: {packetsSent}</span>
                  </div>
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 font-mono text-[11px] text-slate-300 space-y-1.5 h-36 overflow-y-auto">
                    {packetLogs.length === 0 ? (
                      <div className="text-slate-500">Scanning hardware bus for {activeGh.plc_ip}...</div>
                    ) : (
                      packetLogs.map((log, i) => <div key={i} className="border-b border-slate-900 pb-1">{log}</div>)
                    )}
                  </div>
                </div>
              </div>
            </main>
          )}
        </>
      )}

      {/* ADD GREENHOUSE MODAL (WITH PLANT COUNT) */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <form onSubmit={handleCreateGreenhouse} className="bg-slate-900 border border-slate-700 rounded-2xl p-6 w-full max-w-md space-y-3.5">
            <h3 className="text-lg font-bold">Register Physical Greenhouse PLC</h3>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Greenhouse Name</label>
              <input type="text" required placeholder="e.g., Anuradhapura Poly-Tunnel 01" value={newGh.name} onChange={(e) => setNewGh({ ...newGh, name: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Location</label>
                <input type="text" required placeholder="e.g., Anuradhapura" value={newGh.location} onChange={(e) => setNewGh({ ...newGh, location: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-emerald-400 font-semibold block mb-1">පැළ ගණන (Plant Count)</label>
                <input type="number" min="1" required value={newGh.plant_count} onChange={(e) => setNewGh({ ...newGh, plant_count: e.target.value })} className="w-full bg-slate-950 border border-emerald-700 rounded-xl px-3 py-2 text-sm font-bold text-emerald-300" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">ESP32 Static IP Address</label>
                <input type="text" required value={newGh.plc_ip} onChange={(e) => setNewGh({ ...newGh, plc_ip: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Modbus Slave ID</label>
                <input type="text" required value={newGh.slave_id} onChange={(e) => setNewGh({ ...newGh, slave_id: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Crop</label>
                <input type="text" required value={newGh.crop} onChange={(e) => setNewGh({ ...newGh, crop: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Country</label>
                <select value={newGh.country} onChange={(e) => setNewGh({ ...newGh, country: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-sm">
                  <option value="Sri Lanka">Sri Lanka</option>
                  <option value="Japan">Japan</option>
                  <option value="Netherlands">Netherlands</option>
                  <option value="Iran">Iran</option>
                  <option value="Thailand">Thailand</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Growth Day</label>
                <input type="number" min="1" max="180" value={newGh.growth_day} onChange={(e) => setNewGh({ ...newGh, growth_day: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <button type="button" onClick={() => setShowAddModal(false)} className="px-4 py-2 text-xs text-slate-400">Cancel</button>
              <button type="submit" disabled={aiLoading} className="px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 rounded-xl">
                {aiLoading ? 'Saving...' : 'Register & Calculate NPK'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}