import React, { useCallback, useEffect, useState } from "react";
import {
  Leaf, LayoutDashboard, BarChart3, Sliders, ClipboardList, Plus, LogOut,
  Droplets, Thermometer, Sun, Mic, MicOff, Send, Fan, Zap, Sparkles,
  Wifi, WifiOff, AlertTriangle, CheckCircle2, Download, Gauge, Trash2,
  TrendingUp, Activity, Bot, Calendar, RefreshCw, Power, Bug
} from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine, Legend
} from "recharts";
import { api } from "./services/api";
import BlockCodingIDE from "./components/BlockCodingIDE";
import VisionZonePanel from "./components/VisionZonePanel";
import DiseaseMapPanel from "./components/DiseaseMapPanel";

const todayISO = () => new Date().toISOString().slice(0, 10);
const daysSince = (isoDate) => {
  if (!isoDate) return 1;
  return Math.max(1, Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(isoDate).setHours(0, 0, 0, 0)) / 86400000) + 1);
};

export default function App() {
  const [user, setUser] = useState(() => { const s = localStorage.getItem("thurunet_user"); return s ? JSON.parse(s) : null; });
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ username: "gavindu", full_name: "", password: "" });
  const [authErr, setAuthErr] = useState("");

  const [lang, setLang] = useState("both");
  const t = useCallback((si, en) => (lang === "en" ? en : lang === "si" ? si : `${si} / ${en}`), [lang]);

  const [tab, setTab] = useState("dashboard");
  const [crops, setCrops] = useState([]);
  const [ghs, setGhs] = useState([]);
  const [ghLoaded, setGhLoaded] = useState(false);
  const [ghId, setGhId] = useState(null);
  const [modal, setModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newGh, setNewGh] = useState({
    name: "Greenhouse 01", location: "Kandy, Sri Lanka", plc_ip: "192.168.1.150",
    crop: "Strawberry", planted_date: todayISO(), plant_count: 200, auto_pilot: true,
  });

  const [tel, setTel] = useState(null);
  const [hist, setHist] = useState([]);
  const [rules, setRules] = useState([]);
  const [towers, setTowers] = useState([]);
  const [diseaseAlerts, setDiseaseAlerts] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [plcMsg, setPlcMsg] = useState("");
  const [syncingAuto, setSyncingAuto] = useState(false);
  const [scanId, setScanId] = useState(null);
  const [listening, setListening] = useState(false);
  const [voiceTxt, setVoiceTxt] = useState("");
  const [voiceRes, setVoiceRes] = useState(null);

  const gh = ghs.find((g) => g.id === ghId) || ghs[0] || null;

  const logout = () => {
    localStorage.removeItem("thurunet_token"); localStorage.removeItem("thurunet_user");
    setUser(null); setGhs([]); setTel(null); setGhLoaded(false);
  };

  const submitAuth = async (e) => {
    e.preventDefault(); setAuthErr("");
    const res = authMode === "login"
      ? await api.login(authForm.username, authForm.password)
      : await api.register(authForm.username, authForm.full_name, authForm.password);
    if (!res.ok) return setAuthErr(res.error);
    localStorage.setItem("thurunet_token", res.data.token);
    localStorage.setItem("thurunet_user", JSON.stringify(res.data.user));
    setUser(res.data.user);
  };

  const loadInit = useCallback(async () => {
    if (!user) return;
    const [cR, gR, vR] = await Promise.all([api.getCrops(), api.getGreenhouses(), api.getVisionZones(ghId)]);
    if (gR.status === 401) return logout();
    if (cR.ok) setCrops(cR.data.crops || []);
    if (gR.ok) {
      const l = gR.data.greenhouses || [];
      setGhs(l);
      if (l.length && !l.some((x) => x.id === ghId)) setGhId(l[0].id);
      if (!l.length) { setGhId(null); setTel(null); setRules([]); setHist([]); }
    }
    if (vR.ok) {
      setTowers(vR.data.zones || []);
      setDiseaseAlerts(vR.data.disease_alerts || []);
    }
    setGhLoaded(true);
  }, [user, ghId]);

  useEffect(() => { loadInit(); }, [loadInit]);

  const syncGh = useCallback(async () => {
    if (!user || !gh) return;
    const [tR, hR, rR, kR, vR] = await Promise.all([
      api.getTelemetry(gh.id), api.getHistory(gh.id), api.getRules(gh.id), api.getTasks(gh.id), api.getVisionZones(gh.id),
    ]);
    if (tR.ok) setTel(tR.data);
    if (hR.ok) setHist(hR.data.history || []);
    if (rR.ok) setRules(rR.data.rules || []);
    if (kR.ok) setTasks(kR.data.tasks || []);
    if (vR.ok) {
      setTowers(vR.data.zones || []);
      setDiseaseAlerts(vR.data.disease_alerts || []);
    }
  }, [user, gh]);

  useEffect(() => {
    syncGh();
    if (!user || !gh) return;
    const id = setInterval(syncGh, 6000);
    return () => clearInterval(id);
  }, [user, gh, syncGh]);

  const addGh = async (e) => {
    e.preventDefault(); setCreating(true);
    const res = await api.createGreenhouse({ ...newGh, plant_count: Number(newGh.plant_count), growth_day: daysSince(newGh.planted_date), auto_pilot: true });
    setCreating(false);
    if (res.ok) { setModal(false); await loadInit(); setGhId(res.data.greenhouse.id); }
  };

  const deleteGh = async (id) => { await api.deleteGreenhouse(id); setGhId(null); await loadInit(); };
  const toggleAutoPilot = async () => { if (!gh) return; setSyncingAuto(true); await api.setAutoPilot(gh.id, !(tel?.auto_pilot ?? gh.auto_pilot)); await syncGh(); setSyncingAuto(false); };
  const forceSync = async () => { if (!gh) return; setSyncingAuto(true); await api.syncEnvironmentNow(gh.id); await syncGh(); setSyncingAuto(false); };

  const toggleRelay = async (k) => {
    if (!gh) return;
    const res = await api.setRelay(gh.id, k, !(tel?.relays?.[k] === true));
    setPlcMsg(lang === "en" ? (res.data?.message_en || res.error || "") : (res.data?.message_si || res.error || ""));
    syncGh();
  };

  const moveServo = async (ang) => {
    if (!gh) return;
    const res = await api.setServo(gh.id, Number(ang));
    setPlcMsg(lang === "en" ? (res.data?.message_en || res.error || "") : (res.data?.message_si || res.error || ""));
    syncGh();
  };

  const runVoice = async (txt) => {
    if (!gh || !txt.trim()) return;
    const res = await api.sendVoice(gh.id, txt.trim());
    setVoiceRes(res.ok ? res.data : { ok: false, message_si: res.error, message_en: res.error });
    syncGh();
  };

  const startMic = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return setVoiceRes({ ok: false, message_si: "Mic සහාය නැත — කොටුවේ ටයිප් කර යවන්න.", message_en: "Type below." });
    const rec = new SR(); rec.lang = lang === "en" ? "en-US" : "si-LK";
    rec.onstart = () => setListening(true); rec.onend = () => setListening(false);
    rec.onresult = (e) => { const s = e.results[0][0].transcript; setVoiceTxt(s); runVoice(s); };
    rec.start();
  };

  const exportCSV = () => {
    const csv = "ID,Title,Channel,Status,Date,Time\n" + tasks.map((x) => `${x.id},"${x.title}",${x.channel},${x.status},${x.date},${x.time}`).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "thurunet_history.csv"; a.click();
  };

  // --- LOGIN ---
  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#DCE3DF]">
        <div className="w-full max-w-md bg-white rounded-[2rem] shadow-2xl overflow-hidden">
          <div className="greenish-hero text-white p-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#FBC943] text-[#142921] mx-auto flex items-center justify-center mb-3"><Leaf className="w-7 h-7" /></div>
            <h1 className="text-2xl font-extrabold">ThuruNet • තුරුනෙට්</h1>
            <p className="text-xs text-white/80 mt-1">Autonomous AI Smart Greenhouse & Disease Map</p>
          </div>
          <form onSubmit={submitAuth} className="p-7 space-y-4">
            <div className="flex bg-[#F3F6F4] p-1 rounded-full">
              <button type="button" onClick={() => setAuthMode("login")} className={`flex-1 py-2 rounded-full text-xs font-bold ${authMode === "login" ? "bg-[#1B4332] text-white" : "text-[#5E7368]"}`}>පිවිසෙන්න / Login</button>
              <button type="button" onClick={() => setAuthMode("register")} className={`flex-1 py-2 rounded-full text-xs font-bold ${authMode === "register" ? "bg-[#1B4332] text-white" : "text-[#5E7368]"}`}>ලියාපදිංචිය / Register</button>
            </div>
            {authErr && <div className="p-3 rounded-2xl bg-red-50 text-red-700 text-xs font-semibold">{authErr}</div>}
            <input required value={authForm.username} onChange={(e) => setAuthForm({ ...authForm, username: e.target.value })} placeholder="Username (gavindu)" className="w-full px-4 py-2.5 rounded-2xl bg-[#F3F6F4] border text-sm" />
            {authMode === "register" && <input required value={authForm.full_name} onChange={(e) => setAuthForm({ ...authForm, full_name: e.target.value })} placeholder="Full Name / සම්පූර්ණ නම" className="w-full px-4 py-2.5 rounded-2xl bg-[#F3F6F4] border text-sm" />}
            <input required type="password" value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} placeholder="Password" className="w-full px-4 py-2.5 rounded-2xl bg-[#F3F6F4] border text-sm" />
            <button type="submit" className="w-full py-3 rounded-full bg-[#1B4332] text-white font-bold text-sm">{authMode === "login" ? "පිවිසෙන්න / Sign In" : "ගිණුම සාදන්න / Register"}</button>
          </form>
        </div>
      </div>
    );
  }

  // --- ONBOARDING WHEN NO GREENHOUSE ---
  if (ghLoaded && ghs.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#DCE3DF]">
        <div className="w-full max-w-lg bg-white rounded-[2rem] shadow-2xl overflow-hidden">
          <div className="greenish-hero text-white p-7">
            <div className="flex justify-between items-center mb-3">
              <div className="flex items-center gap-2"><div className="w-9 h-9 rounded-xl bg-[#FBC943] text-[#142921] flex items-center justify-center"><Leaf className="w-5 h-5" /></div><span className="text-lg font-extrabold">ThuruNet • තුරුනෙට්</span></div>
              <button onClick={logout} className="px-3 py-1 rounded-full bg-white/15 text-xs font-bold">Logout</button>
            </div>
            <h2 className="text-2xl font-extrabold">ආයුබෝවන් {user.full_name}! / Welcome</h2>
            <p className="text-xs text-emerald-100 mt-1">බෝගය සහ සිටුවූ දිනය ඇතුළත් කළ සැණින් AI Auto-Pilot හරිතාගාරයේ පරිසරය ස්වයංක්‍රීයව සකස් කරයි.</p>
          </div>
          <form onSubmit={addGh} className="p-7 space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="font-bold block mb-1">බෝගය / Crop</label><input list="onb-c" required value={newGh.crop} onChange={(e) => setNewGh({ ...newGh, crop: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border font-semibold" /><datalist id="onb-c">{crops.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.best_country})</option>)}</datalist></div>
              <div><label className="font-bold block mb-1 flex items-center gap-1"><Calendar className="w-3.5 h-3.5 text-[#2D6A4F]" /> සිටුවූ දිනය / Planted</label><input type="date" max={todayISO()} required value={newGh.planted_date} onChange={(e) => setNewGh({ ...newGh, planted_date: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border font-semibold" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required value={newGh.name} onChange={(e) => setNewGh({ ...newGh, name: e.target.value })} placeholder="Greenhouse Name" className="px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border" />
              <input type="number" min="1" required value={newGh.plant_count} onChange={(e) => setNewGh({ ...newGh, plant_count: e.target.value })} placeholder="Plant Count" className="px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required value={newGh.plc_ip} onChange={(e) => setNewGh({ ...newGh, plc_ip: e.target.value })} placeholder="ESP32 PLC IP" className="px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border font-mono" />
              <input required value={newGh.location} onChange={(e) => setNewGh({ ...newGh, location: e.target.value })} placeholder="Location" className="px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border" />
            </div>
            <button type="submit" disabled={creating} className="w-full py-3.5 rounded-full bg-[#1B4332] text-white font-extrabold text-sm flex items-center justify-center gap-2"><Bot className="w-5 h-5 text-[#FBC943]" />{creating ? "..." : "AI Auto-Pilot ආරම්භ කරන්න / Launch"}</button>
          </form>
        </div>
      </div>
    );
  }

  const plan = tel?.climate_plan || gh?.climate_plan;
  const fert = plan?.fertigation, cl = plan?.climate, yf = tel?.yield_forecast, ap = tel?.autopilot_status;
  const autoPilotOn = tel?.auto_pilot ?? gh?.auto_pilot ?? true, online = Boolean(tel?.online), sc = tel?.sensors_connected || {}, alerts = tel?.alerts || [];
  const tempRule = rules.find((r) => r.sensor.toLowerCase().includes("temp"));
  const waterRule = rules.find((r) => r.sensor.toLowerCase().includes("water") || r.sensor.toLowerCase().includes("soil"));
  const lightRule = rules.find((r) => r.sensor.toLowerCase().includes("light"));
  const conditionChartData = cl ? [
    { name: t("උෂ්ණත්වය °C", "Temp °C"), Optimal: cl.temp_max_c, RuleTrigger: tempRule ? Number(tempRule.threshold) : cl.fan_trigger_c, Live: tel?.temperature ?? 0 },
    { name: t("ජලය %", "Water %"), Optimal: cl.water_min_pct, RuleTrigger: waterRule ? Number(waterRule.threshold) : cl.water_min_pct, Live: tel?.water_level ?? 0 },
    { name: t("ආලෝකය kLx", "Light kLx"), Optimal: +(cl.shade_trigger_lux / 1000).toFixed(1), RuleTrigger: lightRule ? +(Number(lightRule.threshold) / 1000).toFixed(1) : +(cl.shade_trigger_lux / 1000).toFixed(1), Live: tel?.light_lux != null ? +(tel.light_lux / 1000).toFixed(1) : 0 },
  ] : [];

  return (
    <div className="min-h-screen p-3 sm:p-6 flex justify-center">
      <div className="w-full max-w-[1380px] bg-[#F3F6F4] rounded-[2rem] shadow-2xl overflow-hidden border border-white/70">
        {/* HERO */}
        <header className="greenish-hero text-white px-5 sm:px-8 pt-5 pb-24 rounded-b-[2.5rem]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#FBC943] text-[#142921] flex items-center justify-center shadow"><Leaf className="w-5 h-5" /></div>
              <div>
                <span className="text-xl font-extrabold tracking-tight">{lang === "si" ? "තුරුනෙට්" : "ThuruNet"}</span>
                {lang === "both" && <span className="ml-2 text-xs font-bold bg-white/15 px-2.5 py-0.5 rounded-full">තුරුනෙට්</span>}
              </div>
            </div>

            <nav className="flex flex-wrap gap-1">
              {[
                { id: "dashboard", l: t("ඩෑෂ්බෝඩ්", "Dashboard"), i: LayoutDashboard },
                { id: "disease", l: t("ලෙඩ රෝග & මැප්", "Disease AI"), i: Bug, badge: diseaseAlerts.length },
                { id: "analytics", l: t("ප්‍රස්තාර", "Charts"), i: BarChart3 },
                { id: "cameras", l: t("කැමරා 6", "Cameras"), i: Sliders },
                { id: "history", l: t("ඉතිහාසය", "History"), i: ClipboardList },
              ].map((n) => {
                const I = n.i;
                return (
                  <button key={n.id} onClick={() => setTab(n.id)} className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition ${tab === n.id ? "bg-white/15 text-[#FBC943]" : "text-white/80 hover:bg-white/10"}`}>
                    <I className="w-4 h-4" /> {n.l}
                    {n.badge > 0 && <span className="px-1.5 py-0.2 rounded-full bg-red-500 text-white text-[10px] font-black">{n.badge}</span>}
                  </button>
                );
              })}
            </nav>

            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold ${online ? "bg-emerald-400/25 text-emerald-100" : "bg-red-500/30 text-red-100"}`}>
                {online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                {online ? t("PLC සම්බන්ධයි", "PLC Online") : t("PLC සම්බන්ධ නැත", "PLC Offline")}
              </span>
              <div className="flex bg-white/15 p-0.5 rounded-full text-[11px] font-bold">
                {[{ id: "both", l: "සිං+EN" }, { id: "si", l: "සිං" }, { id: "en", l: "EN" }].map((b) => (
                  <button key={b.id} onClick={() => setLang(b.id)} className={`px-2.5 py-1 rounded-full ${lang === b.id ? "bg-[#FBC943] text-[#142921]" : "text-white/85"}`}>{b.l}</button>
                ))}
              </div>
              <button onClick={() => setModal(true)} className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-[#FBC943] text-[#142921] text-xs font-extrabold shadow"><Plus className="w-3.5 h-3.5" /> {t("හරිතාගාරයක්", "Add GH")}</button>
              <button onClick={logout} className="p-2 rounded-full bg-white/15 hover:bg-red-500/40"><LogOut className="w-4 h-4" /></button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {ghs.map((g) => (
              <div key={g.id} className={`inline-flex items-center rounded-full text-xs font-bold overflow-hidden ${gh?.id === g.id ? "bg-white text-[#142921] shadow" : "bg-white/10 text-white/90"}`}>
                <button onClick={() => setGhId(g.id)} className="px-3.5 py-1.5">{g.name} • {g.crop} ({t(`දින ${g.growth_day}`, `Day ${g.growth_day}`)})</button>
                <button onClick={() => deleteGh(g.id)} className="pr-2.5 pl-1 py-1.5 opacity-60 hover:opacity-100 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>

          <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7">
              <h1 className="text-3xl font-semibold">{gh ? gh.name : "ThuruNet"}</h1>
              {plan && <p className="text-xs text-emerald-100 mt-1">{t("අනුකරණ දේශගුණය:", "Emulating:")} <b>{plan.emulated_country}</b> • {plan.crop} ({plan.growth_stage}, {t(`දින ${plan.growth_day}`, `Day ${plan.growth_day}`)})</p>}
              <div className="mt-5 flex flex-wrap gap-7">
                <div><p className="text-xs text-white/75 flex items-center gap-1"><Thermometer className="w-3.5 h-3.5 text-[#FBC943]" /> {t("උෂ්ණත්වය", "Temperature")}</p><p className="text-2xl font-bold mt-1">{tel?.temperature != null ? `${tel.temperature}°C` : <span className="text-sm text-amber-200">{t("සම්බන්ධ කර නැත", "Not Connected")}</span>}</p></div>
                <div><p className="text-xs text-white/75 flex items-center gap-1"><Droplets className="w-3.5 h-3.5 text-[#FBC943]" /> {t("ජලය / තෙතමනය", "Water / Moisture")}</p><p className="text-2xl font-bold mt-1">{tel?.water_level != null ? `${tel.water_level}%` : <span className="text-sm text-amber-200">{t("සම්බන්ධ කර නැත", "Not Connected")}</span>}</p></div>
                <div><p className="text-xs text-white/75 flex items-center gap-1"><Sun className="w-3.5 h-3.5 text-[#FBC943]" /> {t("ආලෝකය", "Light")}</p><p className="text-2xl font-bold mt-1">{tel?.light_lux != null ? `${tel.light_lux} Lux` : <span className="text-sm text-amber-200">{t("සම්බන්ධ කර නැත", "Not Connected")}</span>}</p></div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white/10 backdrop-blur-md border border-white/20 rounded-3xl p-4">
              <div className="flex justify-between text-xs mb-2.5"><span className="font-bold">{t("Hardware සෙන්සර්", "Hardware Sensors")} ({gh?.plc_ip || "—"})</span><span>Mask: {tel?.hw_mask ?? 0}</span></div>
              <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
                {[{ l: "Temp G4", ok: sc.temp_sensor }, { l: "LDR G34", ok: sc.ldr_sensor }, { l: "Water G35", ok: sc.water_sensor }, { l: "Aux G14", ok: sc.aux_switch }].map((s) => (
                  <div key={s.l} className={`rounded-2xl py-2 font-bold ${s.ok ? "bg-emerald-400/25 text-emerald-100" : "bg-black/25 text-white/60"}`}><div>{s.l}</div><div className="text-[10px]">{s.ok ? t("සම්බන්ධයි", "OK") : t("නැත", "N/C")}</div></div>
                ))}
              </div>
            </div>
          </div>
        </header>

        {/* MAIN CONTENT */}
        <main className="px-5 sm:px-8 pb-8 -mt-16 relative z-10 space-y-5">
          {tab === "dashboard" && (
            <>
              {ap && (
                <div className="bg-white rounded-3xl p-5 shadow-lg border-2 border-[#2D6A4F]/30">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <div className="flex items-center gap-3">
                      <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${autoPilotOn ? "bg-[#1B4332] text-[#FBC943]" : "bg-gray-200 text-gray-500"}`}><Bot className="w-6 h-6" /></div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-extrabold">{t("තුරුනෙට් ස්වයංක්‍රීය පරිසර පාලකය (AI Auto-Pilot)", "ThuruNet Autonomous AI Controller")}</h2>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">{ap.state} • {ap.last_sync}</span>
                        </div>
                        <p className="text-xs text-[#4D6357]">{t(ap.summary_si, ap.summary_en)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={() => setTab("disease")} className="px-3.5 py-2 rounded-full bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold inline-flex items-center gap-1.5 border border-red-200">
                        <Bug className="w-3.5 h-3.5" /> {t("රෝග සිතියම", "Disease Map")} {diseaseAlerts.length > 0 && `(${diseaseAlerts.length})`}
                      </button>
                      <button onClick={forceSync} disabled={syncingAuto} className="px-3.5 py-2 rounded-full bg-[#E6ECE8] text-xs font-bold inline-flex items-center gap-1"><RefreshCw className={`w-3.5 h-3.5 ${syncingAuto ? "animate-spin" : ""}`} /> Sync</button>
                      <button onClick={toggleAutoPilot} className={`px-4 py-2 rounded-full text-xs font-extrabold inline-flex items-center gap-1 ${autoPilotOn ? "bg-[#1B4332] text-white" : "bg-gray-300 text-gray-800"}`}><Power className="w-3.5 h-3.5" /> {autoPilotOn ? "Auto: ON" : "Auto: OFF"}</button>
                    </div>
                  </div>
                  {ap.decisions?.length > 0 && (
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {ap.decisions.map((d, i) => (
                        <div key={i} className={`rounded-2xl p-3 border text-xs ${d.status === "ADJUSTED" ? "bg-[#FEF3C7] border-[#F59E0B]" : d.status === "ACTIVE" ? "bg-[#E8F8EF] border-[#34D399]" : "bg-[#F8FAF9] border-[#E2EAE5]"}`}>
                          <div className="flex justify-between font-black text-[11px] mb-1"><span>{d.channel}</span><span className="px-2 rounded-full bg-white border text-[10px]">{d.status}</span></div>
                          <p className="text-[11px] font-semibold">{t(d.si, d.en)}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 bg-[#0D2218] text-white rounded-3xl p-5 shadow-lg">
                  <div className="flex justify-between mb-2">
                    <div><h2 className="text-base font-bold flex items-center gap-1.5"><TrendingUp className="w-4 h-4 text-[#FBC943]" />{t("අපේක්ෂිත මුළු අස්වැන්න", "Expected Total Yield")}</h2><p className="text-[11px] text-white/65">{yf ? (lang === "en" ? yf.basis_en : yf.basis_si) : ""}</p></div>
                    {yf && <div className="text-right"><span className="px-3 py-1 rounded-full bg-[#FBC943] text-[#142921] text-xs font-black">{yf.projected_total_yield} {yf.yield_unit}</span><span className="block text-[10px] text-emerald-300 mt-1">Max: {yf.optimal_total_yield} ({yf.efficiency_pct}%)</span></div>}
                  </div>
                  <div className="h-44"><ResponsiveContainer width="100%" height="100%"><AreaChart data={yf?.curve || []} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><XAxis dataKey="day" stroke="#85A693" fontSize={10} /><YAxis stroke="#85A693" fontSize={10} /><Tooltip contentStyle={{ backgroundColor: "#16302A", border: "none", borderRadius: "12px" }} /><Area type="monotone" dataKey="optimal_yield" name="Optimal" stroke="#FBC943" strokeDasharray="4 4" fill="none" /><Area type="monotone" dataKey="projected_yield" name="Projected" stroke="#6EE7B7" fill="#4ADE80" fillOpacity={0.25} strokeWidth={2.5} /></AreaChart></ResponsiveContainer></div>
                </div>

                <div className="lg:col-span-3 bg-[#FBC943] text-[#142921] rounded-3xl p-5 shadow-lg">
                  <div className="flex justify-between items-center mb-3"><h2 className="text-base font-bold">{t("දැනුම්දීම් (රෝග + PLC)", "Live Alerts")}</h2><span className="text-xs font-extrabold bg-white/60 px-2.5 py-0.5 rounded-full">{alerts.length}</span></div>
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {alerts.length === 0 ? <div className="bg-white/70 rounded-2xl p-3 text-xs font-bold flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-700" />{t("සියල්ල සාමාන්‍යයි.", "All optimal.")}</div> : alerts.map((a, i) => (
                      <div key={i} onClick={() => a.zone_key && setTab("disease")} className="cursor-pointer bg-white/85 rounded-2xl p-2.5 text-xs"><p className="font-extrabold flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />{t(a.title_si || a.title, a.title_en || a.title)}</p><p className="text-[11px] opacity-80 mt-0.5">{t(a.detail_si || a.detail, a.detail_en || a.detail)}</p></div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-4 bg-[#E6ECE8] rounded-3xl p-5 shadow-lg flex flex-col justify-between gap-3">
                  {fert && (
                    <div className={`rounded-2xl p-3.5 text-[11px] ${fert.disease_adjusted ? "bg-[#FFFBEB] border-2 border-[#F59E0B]" : "bg-white"}`}>
                      <div className="flex justify-between font-extrabold text-[#1B4332] mb-2">
                        <span>{fert.disease_adjusted ? t("රෝග අනුව Adjust කළ පොහොර", "Disease-Adjusted Feed") : t(`ස්වයංක්‍රීය පොහොර (${fert.plant_count} පැළ)`, `Auto-Fertigation (${fert.plant_count})`)}</span>
                        <span className="bg-[#E2F4EA] px-2 rounded-full">NPK {fert.npk_ratio}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-center">
                        <div className="bg-[#F3F6F4] rounded-xl py-1.5">Albert's<div className="font-extrabold text-xs">{fert.daily_alberts_grams}g</div></div>
                        <div className="bg-[#F3F6F4] rounded-xl py-1.5">{t("වාර", "Doses")}<div className="font-extrabold text-xs">{fert.doses_per_day}x ({fert.grams_per_dose}g)</div></div>
                        <div className="bg-[#F3F6F4] rounded-xl py-1.5">pH / EC<div className="font-extrabold text-xs">{fert.target_ph}/{fert.target_ec_ms}</div></div>
                      </div>
                      <p className="text-[10px] text-[#4D6357] mt-1.5 font-semibold">{t(fert.condition_note_si, fert.condition_note_en)}</p>
                    </div>
                  )}

                  <div className="bg-[#0D2218] text-white rounded-2xl p-3.5">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-xs font-bold flex items-center gap-1.5"><Mic className="w-3.5 h-3.5 text-[#FBC943]" /> {t("තුරුනෙට් වොයිස් පාලනය", "ThuruNet Voice")}</span>
                      <button onClick={startMic} className={`px-3 py-1 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 ${listening ? "bg-red-500 animate-pulse" : "bg-[#FBC943] text-[#142921]"}`}>{listening ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}{listening ? "..." : t("කතා කරන්න", "Speak")}</button>
                    </div>
                    <div className="flex gap-1.5">
                      <input value={voiceTxt} onChange={(e) => setVoiceTxt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && runVoice(voiceTxt)} placeholder="'ෆෑන් ඔන් කරන්න' / 'Turn on pump'" className="flex-1 px-3 py-1.5 rounded-xl bg-white/10 text-xs outline-none" />
                      <button onClick={() => runVoice(voiceTxt)} className="px-3 py-1.5 rounded-xl bg-[#2D6A4F]"><Send className="w-3.5 h-3.5" /></button>
                    </div>
                    {voiceRes && <p className={`text-[11px] mt-1.5 ${voiceRes.ok ? "text-emerald-300" : "text-amber-300"}`}>{t(voiceRes.message_si, voiceRes.message_en)}</p>}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-6 bg-white rounded-3xl p-5 shadow-sm border border-[#E6ECE8]">
                  <h2 className="text-base font-bold flex items-center gap-1.5 mb-2"><Activity className="w-4 h-4 text-[#2D6A4F]" />{t("රූල් සහ කන්ඩිෂන් ප්‍රස්තාරය", "Active Rules vs. Optimal & Live")}</h2>
                  <div className="h-52"><ResponsiveContainer width="100%" height="100%"><BarChart data={conditionChartData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Legend wrapperStyle={{ fontSize: "11px" }} /><Bar dataKey="Optimal" name={t("ප්‍රශස්ත", "Optimal")} fill="#2D6A4F" radius={[8, 8, 0, 0]} /><Bar dataKey="RuleTrigger" name={t("රූල්", "Rule")} fill="#FBC943" radius={[8, 8, 0, 0]} /><Bar dataKey="Live" name={t("සජීවී", "Live")} fill="#3B82F6" radius={[8, 8, 0, 0]} /></BarChart></ResponsiveContainer></div>
                </div>
                <div className="lg:col-span-6 bg-white rounded-3xl p-5 shadow-sm border border-[#E6ECE8]">
                  <h2 className="text-base font-bold mb-2">{t("සජීවී සෙන්සර් ඉතිහාසය", "Live Sensor Telemetry History")}</h2>
                  {hist.length === 0 ? <div className="h-52 flex flex-col items-center justify-center text-xs text-[#5E7368] border border-dashed rounded-2xl"><WifiOff className="w-5 h-5 mb-1 text-amber-500" />{t("සජීවී සෙන්සර් දත්ත තවම නොමැත", "No Live Sensor Readings Yet")}</div> : (
                    <div className="h-52"><ResponsiveContainer width="100%" height="100%"><AreaChart data={hist}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="time" fontSize={10} /><YAxis fontSize={10} /><Tooltip />{cl && <ReferenceLine y={cl.temp_max_c} stroke="#EF4444" strokeDasharray="3 3" />}<Area type="monotone" dataKey="temperature" name="Temp °C" stroke="#2D6A4F" fill="#2D6A4F" fillOpacity={0.2} connectNulls /><Area type="monotone" dataKey="water_level" name="Water %" stroke="#F2A93B" fill="#FBC943" fillOpacity={0.18} connectNulls /></AreaChart></ResponsiveContainer></div>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-3xl p-5 shadow-sm border border-[#E6ECE8]">
                <div className="flex justify-between items-center mb-3"><h2 className="text-base font-bold">{t("තුරුනෙට් Micro-PLC සෘජු පාලනය", "ThuruNet Micro-PLC Manual Control")}</h2>{plcMsg && <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#F3F6F4] text-[#1B4332]">{plcMsg}</span>}</div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {[{ k: "Y0_FAN", l: "Y0 Fan", p: "G26", i: Fan }, { k: "Y1_PUMP", l: "Y1 Pump", p: "G33", i: Droplets }, { k: "Y2_FERT", l: "Y2 Fert", p: "G32", i: Sparkles }, { k: "Y3_AUX", l: "Y3 Light", p: "G25", i: Zap }].map((r) => {
                    const I = r.i, st = tel?.relays?.[r.k];
                    return <button key={r.k} onClick={() => toggleRelay(r.k)} className={`rounded-2xl p-3.5 text-left border ${st === true ? "bg-[#1B4332] text-white" : "bg-[#F8FAF9] border-[#DCE6E0]"}`}><div className="flex justify-between mb-1.5"><I className="w-4 h-4" /><span className="text-[10px] font-extrabold px-2 rounded-full bg-black/10">{st == null ? "Offline" : st ? "ON" : "OFF"}</span></div><p className="text-xs font-bold">{r.l} ({r.p})</p></button>;
                  })}
                  <div className="col-span-2 sm:col-span-1 bg-[#F3F6F4] rounded-2xl p-3.5"><div className="flex justify-between text-xs font-bold"><span className="flex items-center gap-1"><Gauge className="w-4 h-4 text-[#2D6A4F]" /> Shade</span><span>{tel?.servo_angle != null ? `${tel.servo_angle}°` : "Offline"}</span></div><input type="range" min="0" max="90" value={tel?.servo_angle ?? 0} onChange={(e) => moveServo(e.target.value)} className="w-full accent-[#1B4332] mt-2" /></div>
                </div>
              </div>

              <BlockCodingIDE greenhouse={gh} rules={rules} onRulesChanged={syncGh} liveTemp={tel?.temperature} lang={lang} t={t} />
            </>
          )}

          {/* DEDICATED DISEASE AI & 2D GREENHOUSE MAP TAB */}
          {tab === "disease" && (
            <DiseaseMapPanel
              greenhouse={gh}
              towers={towers}
              diseaseAlerts={diseaseAlerts}
              fertigation={fert}
              onRefresh={syncGh}
              lang={lang}
              t={t}
            />
          )}

          {tab === "analytics" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white rounded-3xl p-6 shadow-sm"><h2 className="text-base font-bold mb-3">{t("අපේක්ෂිත අස්වනු වර්ධන වක්‍රය", "Harvest Growth Curve")} ({gh?.crop})</h2><div className="h-64"><ResponsiveContainer width="100%" height="100%"><AreaChart data={yf?.curve || []}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="day" fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Legend /><Area type="monotone" dataKey="optimal_yield" name="Optimal" stroke="#F2A93B" fill="#FBC943" fillOpacity={0.18} /><Area type="monotone" dataKey="projected_yield" name="Projected" stroke="#2D6A4F" fill="#2D6A4F" fillOpacity={0.25} /></AreaChart></ResponsiveContainer></div></div>
              <div className="bg-white rounded-3xl p-6 shadow-sm"><h2 className="text-base font-bold mb-3">{t("රූල් vs. ප්‍රශස්ත vs. සජීවී", "Active Rules vs. Optimal vs. Live")}</h2><div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={conditionChartData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Legend /><Bar dataKey="Optimal" fill="#2D6A4F" radius={[8, 8, 0, 0]} /><Bar dataKey="RuleTrigger" fill="#FBC943" radius={[8, 8, 0, 0]} /><Bar dataKey="Live" fill="#3B82F6" radius={[8, 8, 0, 0]} /></BarChart></ResponsiveContainer></div></div>
            </div>
          )}

          {tab === "cameras" && (
            <VisionZonePanel
              towers={towers}
              scanningId={scanId}
              t={t}
              onScanZone={async (z) => { setScanId(z); await api.scanVision(z, gh?.crop, gh?.id); setScanId(null); syncGh(); }}
              onScanAll={async () => { setScanId("ALL"); await api.scanVision("ALL", gh?.crop, gh?.id); setScanId(null); syncGh(); }}
              onUploadPhoto={async (z, f) => { const r = await api.uploadVisionPhoto(z, gh?.crop, f, gh?.id); if (r.ok) syncGh(); return r; }}
            />
          )}

          {tab === "history" && (
            <div className="bg-white rounded-3xl p-6 shadow-sm">
              <div className="flex justify-between mb-4"><h2 className="text-base font-bold">{t("කාර්ය ඉතිහාසය", "Task & Event History")}</h2><button onClick={exportCSV} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1B4332] text-white text-xs font-bold"><Download className="w-4 h-4" /> CSV</button></div>
              <div className="space-y-2">{tasks.length === 0 ? <p className="text-xs text-center text-[#5E7368] py-6">{t("කාර්යයන් නොමැත.", "No tasks yet.")}</p> : tasks.map((x) => <div key={x.id} className="flex justify-between px-4 py-2.5 rounded-2xl bg-[#F8FAF9] border text-xs"><div><b>{x.title}</b><div className="text-[#5E7368]">{x.date} • {x.time} • {x.channel}</div></div><span className="px-3 py-1 rounded-full bg-[#E6ECE8] font-bold h-fit">{x.status}</span></div>)}</div>
            </div>
          )}
        </main>
      </div>

      {modal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <form onSubmit={addGh} className="bg-white rounded-3xl p-6 w-full max-w-md space-y-3 text-xs shadow-2xl">
            <h3 className="text-base font-extrabold">{t("නව හරිතාගාරයක් එක් කරන්න", "Add Greenhouse")}</h3>
            <input required value={newGh.name} onChange={(e) => setNewGh({ ...newGh, name: e.target.value })} placeholder="Greenhouse Name" className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border" />
            <div className="grid grid-cols-2 gap-2">
              <div><label className="font-bold text-[11px] block mb-1">{t("බෝගය", "Crop")}</label><input list="wcrops" required value={newGh.crop} onChange={(e) => setNewGh({ ...newGh, crop: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-[#F3F6F4] border" /><datalist id="wcrops">{crops.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.best_country})</option>)}</datalist></div>
              <div><label className="font-bold text-[11px] block mb-1">{t("සිටුවූ දිනය", "Planted")} (D{daysSince(newGh.planted_date)})</label><input type="date" max={todayISO()} required value={newGh.planted_date} onChange={(e) => setNewGh({ ...newGh, planted_date: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-[#F3F6F4] border" /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min="1" required value={newGh.plant_count} onChange={(e) => setNewGh({ ...newGh, plant_count: e.target.value })} placeholder="Plant Count" className="px-3 py-2.5 rounded-xl bg-[#F3F6F4] border" />
              <input required value={newGh.plc_ip} onChange={(e) => setNewGh({ ...newGh, plc_ip: e.target.value })} placeholder="ESP32 PLC IP" className="px-3 py-2.5 rounded-xl bg-[#F3F6F4] border font-mono" />
            </div>
            <input required value={newGh.location} onChange={(e) => setNewGh({ ...newGh, location: e.target.value })} placeholder="Location" className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(false)} className="px-4 py-2 rounded-full bg-[#E6ECE8] font-bold">{t("අවලංගු", "Cancel")}</button>
              <button type="submit" disabled={creating} className="px-5 py-2 rounded-full bg-[#1B4332] text-white font-bold">{creating ? "..." : t("සුරකින්න", "Save")}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}