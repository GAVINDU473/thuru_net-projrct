import {followup} from './components/statusFollowup.mjs'
import React, { useCallback, useEffect, useState, useRef } from "react";
import {
  Leaf, LayoutDashboard, BarChart3, Sliders, ClipboardList, Plus, LogOut,
  Droplets, Thermometer, Sun, Mic, MicOff, Send, Fan, Zap, Sparkles,
  Wifi, WifiOff, AlertTriangle, CheckCircle2, Download, Gauge, Trash2,
  TrendingUp, Activity, Bot, Calendar, RefreshCw, Power, Bug, Moon, Eye, EyeOff, ArrowRight, Globe
} from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine, Legend
} from "recharts";
import { api } from "./services/api";
import BlockCodingIDE from "./components/BlockCodingIDE";
import VisionZonePanel from "./components/VisionZonePanel";
import DiseaseMapPanel from "./components/DiseaseMapPanel";
import { ReportsPanel, CropPanel, VisionSchedule, NetworkPanel, Panel } from "./components/PortalPages";
const DigitalTwin = React.lazy(()=>import("./components/DigitalTwin"));
const ResearchAnalytics = React.lazy(()=>import("./components/ResearchAnalytics"));
import "./portal.css";
import { WorkspaceNav, OverviewHero, DashboardOverview } from "./components/GreenishOverview";
import "./greenish.css";
import { CropPicker, LayoutEditor, Credit } from "./components/WorkspaceSetup";
import "./workspace-setup.css";

const todayISO = () => new Date().toLocaleDateString("en-CA");
const daysSince = (isoDate) => {
  if (!isoDate) return 1;
  return Math.max(1, Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(isoDate).setHours(0, 0, 0, 0)) / 86400000) + 1);
};

function Preferences({lang,setLang,theme,changeTheme,t,inverse=false}) {
  return <div className={`tn-preferences ${inverse ? "tn-preferences-inverse" : ""}`}>
    <label className="tn-language" title={t("භාෂාව", "Language")}>
      <Globe size={17} aria-hidden="true" />
      <select aria-label={t("භාෂාව තෝරන්න", "Select language")} value={lang} onChange={e=>setLang(e.target.value)}>
        <option value="en" lang="en">English</option><option value="si" lang="si">සිංහල</option>
      </select>
    </label>
    <button type="button" role="switch" aria-checked={theme==="dark"} aria-label={t("අඳුරු තේමාව", "Dark theme")} title={theme==="dark"?t("ආලෝක තේමාව", "Switch to light theme"):t("අඳුරු තේමාව", "Switch to dark theme")} onClick={changeTheme} className={`tn-theme-switch ${theme==="dark"?"is-dark":""}`}>
      <Sun size={17} aria-hidden="true"/><Moon size={17} aria-hidden="true"/><span className="tn-theme-thumb" aria-hidden="true"/>
    </button>
  </div>;
}

export default function App() {
  const [user, setUser] = useState(() => { const s = localStorage.getItem("thurunet_user"); return s ? JSON.parse(s) : null; });
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ username: "", full_name: "", password: "" });
  const [authErr, setAuthErr] = useState("");

  const [lang, setLang] = useState(() => localStorage.getItem("thurunet_language") === "si" ? "si" : "en");
  const t = useCallback((si, en) => (lang === "si" ? (si ?? en) : (en ?? si)), [lang]);
  const [showPassword,setShowPassword] = useState(false);
  const [authBusy,setAuthBusy] = useState(false);
  useEffect(()=>{document.documentElement.lang=lang;localStorage.setItem("thurunet_language",lang)},[lang]);

  const [tab, setTab] = useState("dashboard");
  const [theme,setTheme]=useState(()=>localStorage.getItem("thurunet_theme")==="dark"?"dark":"light");
  const [setupErr,setSetupErr]=useState("");
  useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem("thurunet_theme",theme)},[theme]);
  const changeTheme=()=>setTheme(v=>v==="dark"?"light":"dark");
  const [crops, setCrops] = useState([]);
  const [ghs, setGhs] = useState([]);
  const [ghLoaded, setGhLoaded] = useState(false);
  const [ghId, setGhId] = useState(null);
  const [modal, setModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newGh, setNewGh] = useState({
    name: "Greenhouse 01", location: "Kandy, Sri Lanka", plc_ip: "192.168.1.150",
    crop: "Strawberry", planted_date: todayISO(), plant_count: 200, auto_pilot: false,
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
  const activeRef=useRef(null);activeRef.current=`${user?.username}:${gh?.id}`;

  const logout = () => {
    localStorage.removeItem("thurunet_token"); localStorage.removeItem("thurunet_user");
    setUser(null); setGhs([]); setTel(null); setGhLoaded(false); setGhId(null); setTab("dashboard"); setHist([]);setTowers([]);setRules([]);setTasks([]);setDiseaseAlerts([]);setVoiceRes(null);
  };

  const submitAuth = async (e) => {
    e.preventDefault(); if(authBusy)return; setAuthErr("");setAuthBusy(true);
    try {
      const res = authMode === "login"
        ? await api.login(authForm.username, authForm.password)
        : await api.register(authForm.username, authForm.full_name, authForm.password);
      if (!res.ok) {setAuthErr(typeof res.error === "string"?res.error:t("ඇතුළත් කළ තොරතුරු පරීක්ෂා කරන්න.","Please check your details."));return;}
      localStorage.setItem("thurunet_token", res.data.token);
      localStorage.setItem("thurunet_user", JSON.stringify(res.data.user));
      setTab("dashboard");setShowPassword(false);setAuthForm({username:"",full_name:"",password:""});setUser(res.data.user);
    } catch {setAuthErr(t("සේවාදායකය හා සම්බන්ධ විය නොහැක. නැවත උත්සාහ කරන්න.","Could not reach the server. Please try again."));}
    finally {setAuthBusy(false);}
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
    const requestKey=activeRef.current;
    const [tR, hR, rR, kR, vR] = await Promise.all([
      api.getTelemetry(gh.id), api.getHistory(gh.id), api.getRules(gh.id), api.getTasks(gh.id), api.getVisionZones(gh.id),
    ]);
    if(requestKey!==activeRef.current)return;
    if (tR.ok) setTel(tR.data); else setTel(null);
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
    const res = await api.createGreenhouse({ ...newGh, plant_count: Number(newGh.plant_count), growth_day: daysSince(newGh.planted_date), auto_pilot: false });
    setCreating(false);
    if (!res.ok) {setSetupErr(typeof res.error==="string"?res.error:"Invalid greenhouse details");return;}
    if (res.ok) { setModal(false);setSetupErr(""); await loadInit(); setGhId(res.data.greenhouse.id);setTab("dashboard"); }
  };

  const deleteGh = async (id) => { if(!window.confirm("Remove this greenhouse? Historical data will no longer be accessible."))return; await api.deleteGreenhouse(id); setGhId(null); await loadInit(); };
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

  const lastReading=useRef(null)
  const voiceSeq=useRef(0)
  const micRef=useRef(null)
  const [micLang,setMicLang]=useState("")
  const [voiceHistory,setVoiceHistory]=useState([])
  const editVoice=value=>{
    voiceSeq.current++
    setVoiceTxt(value)
    setVoiceRes(null)
  }
  useEffect(()=>{
    lastReading.current=null
    setVoiceHistory([])
    setVoiceTxt("")
    setVoiceRes(null)
  },[gh?.id,user?.username])
  useEffect(()=>{
    setListening(false)
    return ()=>{
      voiceSeq.current++
      const mic=micRef.current
      micRef.current=null
      mic?.abort()
    }
  },[tab,gh?.id,user?.username])
  const runVoice=async txt=>{
    if(!gh||!txt.trim()||micRef.current)return
    const key=activeRef.current,seq=++voiceSeq.current
    setVoiceRes(null)
    const previous=lastReading.current
    const question=followup(txt,previous?.owner===key?previous.topic:null)
    lastReading.current=null
    if(!question){
      setVoiceRes({ok:false,message_en:"Ask for a reading first.",message_si:"මුලින්ම සංවේදක අගයක් අහන්න."})
      return
    }
    const res=await api.sendVoice(gh.id,question)
    if(key!==activeRef.current||seq!==voiceSeq.current)return
    const data=res.ok?res.data:{ok:false,message_si:res.error,message_en:res.error}
    if(data.topic)lastReading.current={owner:key,topic:data.topic}
    setVoiceRes({...data,owner:key,seq})
    setVoiceHistory(h=>[{text:txt,kind:data.drafts?'Draft':data.requires_confirmation?'Review':data.ok?'Reply':'Unresolved'},...h].slice(0,8))
  }
  const confirmVoice=async()=>{
    if(!gh||!voiceRes?.requires_confirmation||voiceRes.owner!==activeRef.current||voiceRes.seq!==voiceSeq.current)return
    const seq=++voiceSeq.current
    setVoiceRes(null)
    const r=await api.setRelay(gh.id,voiceRes.channel,voiceRes.state)
    if(seq!==voiceSeq.current)return
    setVoiceRes(r.ok?r.data:{ok:false,message_en:r.error,message_si:r.error})
    syncGh()
  }
  const startMic=()=>{
    if(micRef.current){micRef.current.stop();return}
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition
    const fail=()=>setVoiceRes({ok:false,message_en:"Speech unavailable. Type below.",message_si:"හඬ පහසුකම නැත. පහතින් ලියන්න."})
    editVoice("")
    if(!SR)return fail()
    try{
      const rec=new SR()
      micRef.current=rec
      rec.lang=micLang||(lang==="en"?"en-US":"si-LK")
      rec.onresult=e=>{if(micRef.current===rec)editVoice(e.results[0][0].transcript)}
      rec.onerror=()=>{if(micRef.current===rec)fail()}
      rec.onend=()=>{if(micRef.current===rec){micRef.current=null;setListening(false)}}
      rec.start()
      setListening(true)
    }catch{micRef.current=null;setListening(false);fail()}
  }

  const exportCSV = () => {
    const csv = "ID,Title,Channel,Status,Date,Time\n" + tasks.map((x) => [x.id,x.title,x.channel,x.status,x.date,x.time].map(v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"').join(',')).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "thurunet_history.csv"; a.click();
  };

  // --- LOGIN ---
  if (!user) {
    const registering=authMode === "register";
    return (
      <div className="tn-auth-page">
        <div className="tn-auth-shell">
          <aside className="tn-auth-brand">
            <div className="tn-auth-logo"><Leaf size={28}/><span>ThurNet</span></div>
            <div className="tn-auth-illustration" aria-hidden="true">
              <svg viewBox="0 0 340 230" fill="none"><circle cx="171" cy="112" r="96" fill="#fff" opacity=".07"/><path d="M40 195H300M70 195V89L170 30L270 89V195M70 89H270M170 30V195M120 60V89M220 60V89" stroke="#d9f4dc" strokeWidth="2" strokeLinecap="round"/><path d="M92 173H144V193H92zM196 173H248V193H196z" fill="#b9d898" opacity=".85"/><path d="M118 173v-49M118 148c-25 0-26-25-26-25 22 0 26 16 26 25ZM118 158c25 0 26-25 26-25-22 0-26 16-26 25ZM222 173v-49M222 148c-25 0-26-25-26-25 22 0 26 16 26 25ZM222 158c25 0 26-25 26-25-22 0-26 16-26 25Z" stroke="#c9e5a5" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="170" cy="106" r="9" fill="#fbc943"/><path d="M155 106h30M170 91v30" stroke="#fbc943" strokeWidth="2" strokeLinecap="round"/></svg>
            </div>
            <div><p className="tn-auth-eyebrow">{t("බුද්ධිමත් වගා කළමනාකරණය", "SMART GREENHOUSE MANAGEMENT")}</p><h1>{t("ඔබේ වගාව. ඔබේ පාලනය.","Grow smarter. Stay in control.")}</h1><p>{t("ඔබේ හරිතාගාරය එක් තැනකින් නිරීක්ෂණය කරන්න, කළමනාකරණය කරන්න සහ ස්වයංක්‍රීය කරන්න.","Monitor, manage and automate your greenhouse in one connected workspace.")}</p></div>
          </aside>
          <section className="tn-auth-content">
            <div className="tn-auth-top"><span className="tn-mobile-brand"><Leaf size={20}/> ThurNet</span><Preferences {...{lang,setLang,theme,changeTheme,t}}/></div>
            <div className="tn-auth-heading"><p>{t("ඔබේ හරිතාගාර කළමනාකරණ පද්ධතිය", "YOUR GREENHOUSE WORKSPACE")}</p><h2>{registering?t("ගිණුමක් සාදන්න","Create your account"):t("නැවත සාදරයෙන් පිළිගනිමු","Welcome back")}</h2><span>{registering?t("ආරම්භ කිරීමට ඔබගේ තොරතුරු ඇතුළත් කරන්න.","Enter your details to get started."):t("ඔබේ හරිතාගාරයට පිවිසෙන්න.","Sign in to your greenhouse dashboard.")}</span></div>
            <form onSubmit={submitAuth} className="tn-auth-form">
              {authErr&&<div role="alert" className="tn-auth-error">{authErr}</div>}
              {registering&&<label htmlFor="tn-name">{t("සම්පූර්ණ නම","Full name")}<input id="tn-name" required minLength={2} autoComplete="name" value={authForm.full_name} onChange={e=>setAuthForm({...authForm,full_name:e.target.value})} placeholder={t("ඔබගේ නම","Your full name")}/></label>}
              <label htmlFor="tn-username">{t("පරිශීලක නාමය","Username")}<input id="tn-username" required autoComplete="username" minLength={registering?3:undefined} value={authForm.username} onChange={e=>setAuthForm({...authForm,username:e.target.value})} placeholder={t("පරිශීලක නාමය ඇතුළත් කරන්න","Enter your username")}/></label>
              <label htmlFor="tn-password">{t("මුරපදය","Password")}<div className="tn-password-wrap"><input id="tn-password" required type={showPassword?"text":"password"} autoComplete={registering?"new-password":"current-password"} minLength={registering?4:undefined} value={authForm.password} onChange={e=>setAuthForm({...authForm,password:e.target.value})} placeholder={t("මුරපදය ඇතුළත් කරන්න","Enter your password")}/><button type="button" aria-label={showPassword?t("මුරපදය සඟවන්න","Hide password"):t("මුරපදය පෙන්වන්න","Show password")} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={19}/>:<Eye size={19}/>}</button></div></label>
              <button type="submit" className="tn-auth-submit" disabled={authBusy}>{authBusy?t("කරුණාකර රැඳී සිටින්න…","Signing in…"):registering?t("ගිණුම සාදන්න","Create account"):t("පිවිසෙන්න","Sign in")}<ArrowRight size={19}/></button>
            </form>
            <p className="tn-auth-alternate">{registering?t("දැනටමත් ගිණුමක් තිබේද?","Already have an account?"):t("ගිණුමක් නැද්ද?","Don't have an account?")} <button type="button" onClick={()=>{setAuthMode(registering?"login":"register");setAuthErr("");setShowPassword(false)}} disabled={authBusy}>{registering?t("පිවිසෙන්න","Sign in"):t("ලියාපදිංචි වන්න","Create account")}</button></p>
            <Credit t={t}/>
          </section>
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
              <div className="flex items-center gap-2"><div className="w-9 h-9 rounded-xl bg-[#FBC943] text-[#142921] flex items-center justify-center"><Leaf className="w-5 h-5" /></div><span className="text-lg font-extrabold">ThurNet</span></div>
              <button onClick={logout} className="px-3 py-1 rounded-full bg-white/15 text-xs font-bold">{t("ඉවත් වන්න","Sign out")}</button>
            </div>
            <h2 className="text-2xl font-extrabold">{t("ආයුබෝවන්","Welcome")}, {user.full_name}!</h2>
            <p className="text-xs text-emerald-100 mt-1">{t("බෝගය සහ සිටුවූ දිනය තෝරන්න. ස්වයංක්‍රීය පාලනය සක්‍රීය කිරීමට පෙර ඉලක්ක පරීක්ෂා කරන්න.","Choose crop and planting date. Review the suggested climate targets before enabling automation.")}</p>
          </div>
          <form onSubmit={addGh} className="p-7 space-y-4 text-sm tn-setup-form">
            <div className="flex justify-end"><Preferences {...{lang,setLang,theme,changeTheme,t}}/></div>
            {setupErr&&<p className="tn-error">{setupErr}</p>}
            <label>{t("වගා දිනය","Growth day")}<input type="number" min="1" max="36500" value={daysSince(newGh.planted_date)} onChange={e=>{let d=new Date();d.setDate(d.getDate()-Math.max(0,Number(e.target.value)-1));setNewGh({...newGh,planted_date:d.toLocaleDateString("en-CA")})}}/></label>
            <div className="grid grid-cols-2 gap-3">
              <CropPicker crops={crops} value={newGh.crop} onChange={crop=>setNewGh(old=>({...old,crop}))} t={t}/>
              <div><label className="font-bold block mb-1 flex items-center gap-1"><Calendar className="w-3.5 h-3.5 text-[#2D6A4F]" /> {t("සිටුවූ දිනය","Planting date")}</label><input type="date" max={todayISO()} required value={newGh.planted_date} onChange={(e) => setNewGh({ ...newGh, planted_date: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border font-semibold" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required value={newGh.name} onChange={(e) => setNewGh({ ...newGh, name: e.target.value })} placeholder={t("හරිතාගාරයේ නම","Greenhouse Name")} className="px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border" />
              <input type="number" min="1" required value={newGh.plant_count} onChange={(e) => setNewGh({ ...newGh, plant_count: e.target.value })} placeholder={t("පැළ ගණන","Plant Count")} className="px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required value={newGh.plc_ip} onChange={(e) => setNewGh({ ...newGh, plc_ip: e.target.value })} placeholder={t("ESP32 PLC IP ලිපිනය","ESP32 PLC IP")} className="px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border font-mono" />
              <input required value={newGh.location} onChange={(e) => setNewGh({ ...newGh, location: e.target.value })} placeholder={t("ස්ථානය","Location")} className="px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border" />
            </div>
            <button type="submit" disabled={creating} className="w-full py-3.5 rounded-full bg-[#1B4332] text-white font-extrabold text-sm flex items-center justify-center gap-2"><Bot className="w-5 h-5 text-[#FBC943]" />{creating ? "..." : t("හරිතාගාරය සාදන්න","Create greenhouse")}</button>
          </form>
          <Credit t={t}/>
        </div>
      </div>
    );
  }

  const plan = tel?.climate_plan || gh?.climate_plan;
  const fert = plan?.fertigation, cl = plan?.climate, yf = tel?.yield_forecast, ap = tel?.autopilot_status;
  const autoPilotOn = tel?.auto_pilot ?? gh?.auto_pilot ?? false, online = Boolean(tel?.online), sc = tel?.sensors_connected || {}, alerts = tel?.alerts || [];
  const tempRule = rules.find((r) => r.sensor.toLowerCase().includes("temp"));
  const waterRule = rules.find((r) => r.sensor.toLowerCase().includes("water") || r.sensor.toLowerCase().includes("soil"));
  const lightRule = rules.find((r) => r.sensor.toLowerCase().includes("light"));
  const conditionChartData = cl ? [
    { name: t("උෂ්ණත්වය °C", "Temp °C"), Optimal: cl.temp_max_c, RuleTrigger: tempRule ? Number(tempRule.threshold) : cl.fan_trigger_c, Live: tel?.temperature ?? null },
    { name: t("ජලය %", "Water %"), Optimal: cl.water_min_pct, RuleTrigger: waterRule ? Number(waterRule.threshold) : cl.water_min_pct, Live: tel?.water_level ?? null },
    { name: t("ආලෝකය kLx", "Light kLx"), Optimal: +(cl.shade_trigger_lux / 1000).toFixed(1), RuleTrigger: lightRule ? +(Number(lightRule.threshold) / 1000).toFixed(1) : +(cl.shade_trigger_lux / 1000).toFixed(1), Live: tel?.light_lux != null ? +(tel.light_lux / 1000).toFixed(1) : null },
  ] : [];

  return (
    <div className="gn-page">
      <div className="gn-shell">
        {/* HERO */}
        <header className={`gn-header ${tab==="dashboard"?"gn-header-overview":""}`}>
          <div className="gn-topbar">
            <button className="gn-brand" onClick={()=>setTab("dashboard")}><Leaf size={23}/><span>ThurNet</span></button>
            <WorkspaceNav {...{tab,setTab,t}}/>
            <div className="gn-top-actions"><Preferences {...{lang,setLang,theme,changeTheme,t}} inverse/><button className="gn-profile" onClick={()=>setTab("settings")} title={user.full_name||user.username} aria-label={t("ගිණුම","Account settings")}>{(user.full_name||user.username||"U").slice(0,1).toUpperCase()}</button><button className="gn-signout" onClick={logout} aria-label={t("ඉවත් වන්න","Sign out")} title={t("ඉවත් වන්න","Sign out")}><LogOut size={17}/></button></div>
          </div>
          <div className="gn-workspace"><label className="gn-gh-picker"><span>{t("හරිතාගාරය","Greenhouse")}</span><select aria-label={t("හරිතාගාරය තෝරන්න","Select greenhouse")} value={gh?.id??""} onChange={e=>{setTel(null);setHist([]);setRules([]);setTasks([]);setTowers([]);setDiseaseAlerts([]);setVoiceRes(null);setGhId(Number(e.target.value));setTab("dashboard")}}>{ghs.map(g=><option key={g.id} value={g.id}>{g.name} · {g.crop}</option>)}</select></label><button className="gn-add" onClick={()=>setModal(true)}><Plus size={16}/>{t("එක් කරන්න","Add")}</button><span className="gn-connection"><span className={`gn-dot ${online?"on":""}`}/>{online?t("PLC සම්බන්ධයි","PLC online"):t("PLC සම්බන්ධ නැත","PLC offline")}</span></div>
          {tab === "dashboard" && <OverviewHero {...{gh,plan,tel,online,t}}/>}
        </header>

        {/* MAIN CONTENT */}
        <main className={`gn-main ${tab==="dashboard"?"gn-main-overview":""} space-y-5`}>
          {tab === "dashboard" && (
            <>
              <DashboardOverview {...{yf,alerts,towers,tasks,online,t}} go={setTab}/>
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
                <div className="gn-sensor-strip"><strong>{t("සෙන්සර් සම්බන්ධතාව", "Sensor connectivity")}</strong>{[{label:"Temp G4",connected:sc.temp_sensor},{label:"LDR G34",connected:sc.ldr_sensor},{label:"Water G35",connected:sc.water_sensor},{label:"Float G14",connected:sc.aux_switch}].map(x=><span key={x.label}><i className={`gn-dot ${online&&x.connected?"on":""}`}/>{x.label} · {online&&x.connected?t("සම්බන්ධයි","Connected"):t("සම්බන්ධ නැත","Not connected")}</span>)}</div>
                <div className="flex justify-between items-center mb-3"><h2 className="text-base font-bold">{t("තුරුනෙට් Micro-PLC සෘජු පාලනය", "ThuruNet Micro-PLC Manual Control")}</h2>{plcMsg && <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#F3F6F4] text-[#1B4332]">{plcMsg}</span>}</div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {[{ k: "Y0_FAN", l: "Y0 Fan", p: "G26", i: Fan }, { k: "Y1_PUMP", l: "Y1 Pump", p: "G33", i: Droplets }, { k: "Y2_FERT", l: "Y2 Fert", p: "G32", i: Sparkles }, { k: "Y3_AUX", l: "Y3 AUX (reserved)", p: "G25", i: Zap }].map((r) => {
                    const I = r.i, st = tel?.relays?.[r.k];
                    return <button key={r.k} onClick={() => toggleRelay(r.k)} className={`rounded-2xl p-3.5 text-left border ${st === true ? "bg-[#1B4332] text-white" : "bg-[#F8FAF9] border-[#DCE6E0]"}`}><div className="flex justify-between mb-1.5"><I className="w-4 h-4" /><span className="text-[10px] font-extrabold px-2 rounded-full bg-black/10">{st == null ? "Offline" : st ? "ON" : "OFF"}</span></div><p className="text-xs font-bold">{r.l} ({r.p})</p></button>;
                  })}
                  <div className="col-span-2 sm:col-span-1 bg-[#F3F6F4] rounded-2xl p-3.5"><div className="flex justify-between text-xs font-bold"><span className="flex items-center gap-1"><Gauge className="w-4 h-4 text-[#2D6A4F]" /> Shade</span><span>{tel?.servo_angle != null ? `${tel.servo_angle}°` : "Offline"}</span></div><input type="range" min="0" max="90" value={tel?.servo_angle ?? 0} onChange={(e) => moveServo(e.target.value)} className="w-full accent-[#1B4332] mt-2" /></div>
                </div>
              </div>


            </>
          )}

          {tab === "voice" && <Panel title="Voice AI assistant" subtitle="Review the transcript before sending. Singlish can also be typed.">                  <div className="bg-[#0D2218] text-white rounded-2xl p-3.5">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-xs font-bold flex items-center gap-1.5"><Mic className="w-3.5 h-3.5 text-[#FBC943]" /> {t("තුරුනෙට් වොයිස් පාලනය", "ThuruNet Voice")}</span>
                      <select aria-label="Speech language" disabled={listening} className="text-black bg-white rounded-lg p-1" value={micLang} onChange={e=>setMicLang(e.target.value)}>
                        <option value="">Auto · UI</option><option value="si-LK">සිංහල</option><option value="en-US">English</option>
                      </select>
                      <button onClick={startMic} className={`px-3 py-1 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 ${listening ? "bg-red-500 animate-pulse" : "bg-[#FBC943] text-[#142921]"}`}>{listening ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}{listening ? "..." : t("කතා කරන්න", "Speak")}</button>
                    </div>
                    <div className="flex gap-1.5">
                      <input value={voiceTxt} maxLength={500} disabled={listening} onChange={(e) => editVoice(e.target.value)} onKeyDown={(e) => e.key === "Enter" && runVoice(voiceTxt)} placeholder={t("ෆෑන් ඔන් කරන්න","Turn on the fan")} className="flex-1 px-3 py-1.5 rounded-xl bg-white/10 text-xs outline-none" />
                      <button onClick={() => runVoice(voiceTxt)} className="px-3 py-1.5 rounded-xl bg-[#2D6A4F]"><Send className="w-3.5 h-3.5" /></button>
                    </div>
                    <div className="flex flex-wrap gap-2 my-3">
                      {["If temperature is above 30 turn fan on and below 25 turn fan off","Temperature eka 30ta wadi nam fan eka danna","උෂ්ණත්වය 30ට වැඩි නම් ෆෑන් එක දාන්න"].map((sample,i)=><button disabled={listening} className="text-xs underline" key={i} onClick={()=>editVoice(sample)}>{["English example","Singlish","සිංහල"][i]}</button>)}
                    </div>
                    {voiceRes?.owner===activeRef.current&&voiceRes?.drafts?.map(r=><p key={r.operator}>IF Temperature {r.operator} {r.threshold} °C → FAN {r.action}</p>)}
                    {voiceRes?.owner===activeRef.current&&voiceRes?.drafts?.length>0&&<button className="tn-button mt-2" onClick={()=>setTab("blocks")}>{t("Block Studio වෙත යන්න","Review in Block Studio")}</button>}
                    <div className="flex flex-wrap gap-2 py-2 text-xs">
                      {["Temperature","Light level","Fan status","Water level"].map(q=><button key={q} disabled={listening} className="rounded-xl border px-3 py-2" onClick={()=>{editVoice(q);runVoice(q)}}>{q}</button>)}
                      {voiceRes?.topic&&<button disabled={listening} className="rounded-xl border px-3 py-2" onClick={()=>{editVoice("Check again");runVoice("Check again")}}>{t("ආයෙත් බලන්න","Check again")}</button>}
                    </div>
                    {voiceHistory.length>0&&<details className="text-xs py-2"><summary>Recent inputs · session only</summary>{voiceHistory.map((x,i)=><button className="block py-1" key={i} disabled={listening} onClick={()=>editVoice(x.text)}>{x.kind} · {x.text}</button>)}</details>}
                    {voiceRes?.requires_confirmation && voiceRes.seq===voiceSeq.current && voiceRes.owner===activeRef.current && <button className="tn-button mt-2" onClick={confirmVoice}>Confirm hardware command</button>}
                    {voiceRes && <p role="status" className={`text-sm mt-2 p-3 rounded-xl bg-white/10 ${voiceRes.ok ? "text-emerald-300" : "text-amber-300"}`}>{t(voiceRes.message_si, voiceRes.message_en)}</p>}
                  </div></Panel>}
          {tab === "blocks" && <><Panel title="Block Studio" subtitle="Validated temperature/fan rules can execute when live hardware and Auto-Pilot are enabled. Other saved rules are advisory until commissioned."/><BlockCodingIDE key={gh?.id} voiceDrafts={voiceRes?.owner===activeRef.current?voiceRes?.drafts:null} greenhouse={gh} rules={rules} onRulesChanged={syncGh} liveTemp={tel?.temperature} lang={lang} t={t}/></>}
          {["crop","growth","fertigation"].includes(tab) && <CropPanel gh={gh} plan={plan} mode={tab}/>}
          {["reports","inventory","trading"].includes(tab) && gh && <ReportsPanel key={gh.id+tab} gh={gh} initial={tab==="inventory"?"Inventory":tab==="trading"?"Trading & Finance":"Harvest"}/>}
          {tab === "twin" && <React.Suspense fallback={<p>Loading…</p>}><DigitalTwin key={gh?.id} gh={gh} plan={plan} t={t}/></React.Suspense>}
          {tab === "research" && <React.Suspense fallback={<p>Loading…</p>}><ResearchAnalytics key={gh?.id} ghId={gh?.id} t={t}/></React.Suspense>}
          {tab === "network" && <NetworkPanel gh={gh} tel={tel} towers={towers} user={user}/>}
          {tab === "settings" && <Panel title="Account & greenhouse settings" subtitle={user.full_name}><p>Username: {user.username}</p><p>Greenhouse: {gh?.name} · ID: {gh?.id}</p><p className="tn-muted">Hardware and camera assignment are controlled by the server configuration.</p><div className="tn-toolbar"><Preferences {...{lang,setLang,theme,changeTheme,t}}/><button onClick={()=>setModal(true)}>{t("හරිතාගාරයක් එක් කරන්න","Add greenhouse")}</button>{gh&&<button onClick={()=>deleteGh(gh.id)}>{t("හරිතාගාරය ඉවත් කරන්න","Remove greenhouse")}</button>}<button onClick={logout}>{t("ඉවත් වන්න","Sign out")}</button></div></Panel>}
          {tab === "disease" && <Panel title="Disease reports" subtitle="Image-based AI suspicions need human verification. No automatic chemical dosing.">{diseaseAlerts.length?diseaseAlerts.map(a=><div key={a.zone_key} className="tn-metric mb-2"><strong>{t(a.title_si,a.title_en)}</strong><p>{t(a.detail_si,a.detail_en)}</p><button className="tn-button" onClick={()=>setTab("map")}>View map</button></div>):<p className="tn-muted">No recorded disease alerts. This does not prove that all plants are healthy.</p>}</Panel>}
          {/* DEDICATED DISEASE AI & 2D GREENHOUSE MAP TAB */}
          {tab === "map" && gh && (
            <><LayoutEditor key={gh.id} gh={gh} t={t} onRefresh={syncGh}/><DiseaseMapPanel
              greenhouse={gh}
              towers={towers}
              diseaseAlerts={diseaseAlerts}
              fertigation={fert}
              onRefresh={syncGh}
              lang={lang}
              t={t}
            /></>
          )}

          {tab === "analytics" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white rounded-3xl p-6 shadow-sm"><h2 className="text-base font-bold mb-3">{t("අපේක්ෂිත අස්වනු වර්ධන වක්‍රය", "Harvest Growth Curve")} ({gh?.crop})</h2><div className="h-64"><ResponsiveContainer width="100%" height="100%"><AreaChart data={yf?.curve || []}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="day" fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Legend /><Area type="monotone" dataKey="optimal_yield" name="Optimal" stroke="#F2A93B" fill="#FBC943" fillOpacity={0.18} /><Area type="monotone" dataKey="projected_yield" name="Projected" stroke="#2D6A4F" fill="#2D6A4F" fillOpacity={0.25} /></AreaChart></ResponsiveContainer></div></div>
              <div className="bg-white rounded-3xl p-6 shadow-sm"><h2 className="text-base font-bold mb-3">{t("රූල් vs. ප්‍රශස්ත vs. සජීවී", "Active Rules vs. Optimal vs. Live")}</h2><div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={conditionChartData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Legend /><Bar dataKey="Optimal" fill="#2D6A4F" radius={[8, 8, 0, 0]} /><Bar dataKey="RuleTrigger" fill="#FBC943" radius={[8, 8, 0, 0]} /><Bar dataKey="Live" fill="#3B82F6" radius={[8, 8, 0, 0]} /></BarChart></ResponsiveContainer></div></div>
            </div>
          )}

          {tab === "cameras" && gh && (
            <><LayoutEditor key={gh.id} gh={gh} t={t} onRefresh={syncGh}/><VisionSchedule gh={gh}/><VisionZonePanel
              towers={towers}
              scanningId={scanId}
              t={t}
              onScanZone={async (z) => { setScanId(z); await api.scanVision(z, gh?.crop, gh?.id); setScanId(null); syncGh(); }}
              onScanAll={async () => { setScanId("ALL"); await api.scanVision("ALL", gh?.crop, gh?.id); setScanId(null); syncGh(); }}
              onUploadPhoto={async (z, f) => { const r = await api.uploadVisionPhoto(z, gh?.crop, f, gh?.id); if (r.ok) syncGh(); return r; }}
            /></>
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
            {setupErr&&<p className="tn-error">{setupErr}</p>}
            <h3 className="text-base font-extrabold">{t("නව හරිතාගාරයක් එක් කරන්න", "Add Greenhouse")}</h3>
            <input required value={newGh.name} onChange={(e) => setNewGh({ ...newGh, name: e.target.value })} placeholder={t("හරිතාගාරයේ නම","Greenhouse Name")} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border" />
            <div className="grid grid-cols-2 gap-2">
              <CropPicker crops={crops} value={newGh.crop} onChange={crop=>setNewGh(old=>({...old,crop}))} t={t}/>
              <div><label className="font-bold text-[11px] block mb-1">{t("සිටුවූ දිනය", "Planted")} (D{daysSince(newGh.planted_date)})</label><input type="date" max={todayISO()} required value={newGh.planted_date} onChange={(e) => setNewGh({ ...newGh, planted_date: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-[#F3F6F4] border" /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min="1" required value={newGh.plant_count} onChange={(e) => setNewGh({ ...newGh, plant_count: e.target.value })} placeholder={t("පැළ ගණන","Plant Count")} className="px-3 py-2.5 rounded-xl bg-[#F3F6F4] border" />
              <input required value={newGh.plc_ip} onChange={(e) => setNewGh({ ...newGh, plc_ip: e.target.value })} placeholder={t("ESP32 PLC IP ලිපිනය","ESP32 PLC IP")} className="px-3 py-2.5 rounded-xl bg-[#F3F6F4] border font-mono" />
            </div>
            <input required value={newGh.location} onChange={(e) => setNewGh({ ...newGh, location: e.target.value })} placeholder={t("ස්ථානය","Location")} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3F6F4] border" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(false)} className="px-4 py-2 rounded-full bg-[#E6ECE8] font-bold">{t("අවලංගු", "Cancel")}</button>
              <button type="submit" disabled={creating} className="px-5 py-2 rounded-full bg-[#1B4332] text-white font-bold">{creating ? "..." : t("සුරකින්න", "Save")}</button>
            </div>
          </form>
        </div>
      )}
      <Credit t={t}/>
    </div>
  );
}