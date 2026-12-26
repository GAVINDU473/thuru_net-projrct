import React, { useMemo, useState } from "react";
import {
  Blocks, Code2, Plus, Trash2, CheckCircle2, AlertTriangle, XCircle,
  Sparkles, Wrench, ArrowRight, Thermometer, Droplets, Sun, Cpu, Copy, Check, Zap
} from "lucide-react";
import { api } from "../services/api";

const UNITS = { Temperature: "°C", "Water Level": "%", Light: "Lux" };

const PRESETS = [
  { label_si: "තාප ආරක්ෂණය", label_en: "Heat Cooling", sensor: "Temperature", operator: ">", threshold: "25", device: "Y0_FAN", action: "ON", color: "bg-orange-50 text-orange-800 border-orange-200" },
  { label_si: "ස්වයංක්‍රීය ජලය", label_en: "Auto Watering", sensor: "Water Level", operator: "<", threshold: "55", device: "Y1_PUMP", action: "ON", color: "bg-sky-50 text-sky-800 border-sky-200" },
  { label_si: "මධ්‍යහ්න සෙවණ දැල", label_en: "Midday Shade", sensor: "Light", operator: ">", threshold: "40000", device: "SERVO", action: "90", color: "bg-amber-50 text-amber-800 border-amber-200" },
  { label_si: "අඩු ආලෝක ලයිට්", label_en: "Low-Light Boost", sensor: "Light", operator: "<", threshold: "15000", device: "Y3_AUX", action: "ON", color: "bg-purple-50 text-purple-800 border-purple-200" },
];

export default function BlockCodingIDE({ voiceDrafts, greenhouse, rules, onRulesChanged, liveTemp, lang, t }) {
  const [notice,notify]=useState("")
  const [mode, setMode] = useState("blocks");
  const [draft, setDraft] = useState({ sensor: "Temperature", operator: ">", threshold: "25", device: "Y0_FAN", action: "ON" });
  const [validation, setValidation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const checkAi = async (cand = draft) => {
    if (!greenhouse) return;
    setBusy(true);
    const res = await api.validateRule({
      crop: greenhouse.crop,
      growth_day: greenhouse.growth_day,
      sensor: cand.sensor,
      operator: cand.operator,
      threshold: Number(cand.threshold),
      device: cand.device,
      action: cand.action,
      ambient_temp: liveTemp,
    });
    setBusy(false);
    if (res.ok) setValidation(res.data);
  };

  const saveRule = async () => {
    if (!greenhouse) return;
    setBusy(true);
    notify("")
    const res = await api.addRule(greenhouse.id, {
      source: "Block Studio",
      sensor: draft.sensor,
      operator: draft.operator,
      threshold: Number(draft.threshold),
      unit: UNITS[draft.sensor] || "",
      device: draft.device,
      action: draft.action,
      qos: "HIGH",
    });
    setBusy(false);
    if (res.ok) {
      setValidation(res.data.validation);
      notify(t("නීතිය සුරැකිණි","Rule saved"))
      onRulesChanged();
    } else notify(res.error||"Rule could not be saved")
  };

  const applyPreset = (p) => {
    const next = { sensor: p.sensor, operator: p.operator, threshold: p.threshold, device: p.device, action: p.action };
    setDraft(next);
    checkAi(next);
  };

  const applyFix = () => {
    const s = validation?.suggested_rule;
    if (!s) return;
    const fixed = { sensor: s.sensor, operator: s.operator, threshold: String(s.threshold), device: s.device, action: s.action };
    setDraft(fixed);
    checkAi(fixed);
  };

  const SensorIcon = ({ sensor }) => {
    const s = sensor.toLowerCase();
    if (s.includes("temp")) return <Thermometer className="w-3.5 h-3.5" />;
    if (s.includes("light")) return <Sun className="w-3.5 h-3.5" />;
    return <Droplets className="w-3.5 h-3.5" />;
  };

  const codeText = useMemo(() => {
    if (!greenhouse) return "# Select or add a greenhouse first";
    const lines = [
      `# AgriVoice Micro-PLC Compiled Automation Logic`,
      `# Greenhouse: ${greenhouse.name} | Crop: ${greenhouse.crop} (Day ${greenhouse.growth_day})`,
      `# Target Modbus TCP PLC: ${greenhouse.plc_ip}:502\n`,
      `def run_plc_cycle(temp_c, water_pct, light_lux, plc):`,
    ];
    if (!rules.length) {
      lines.push("    pass  # No active blocks");
    } else {
      rules.forEach((r) => {
        const v = r.sensor.toLowerCase().includes("temp") ? "temp_c" : r.sensor.toLowerCase().includes("light") ? "light_lux" : "water_pct";
        const op = r.operator === "=" ? "==" : r.operator;
        const act = r.device === "SERVO"
          ? `plc.write_servo(${parseInt(r.action, 10) || 0})`
          : `plc.write_relay("${r.device}", ${r.action === "ON" ? "True" : "False"})`;
        lines.push(`    if ${v} is not None and ${v} ${op} ${r.threshold}:`);
        lines.push(`        ${act}  # [${r.source} | AI: ${r.validation?.verdict || "OK"}]`);
      });
    }
    return lines.join("\n");
  }, [greenhouse, rules]);

  const copyCode = () => {
    navigator.clipboard.writeText(codeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-[#E6ECE8]">
      {voiceDrafts?.length>0&&<div className="mb-4 p-4 rounded-xl bg-emerald-50 text-emerald-950">
        <strong>{t("හඬ නීති කෙටුම්පත්","Voice drafts")}</strong>
        <p>{t("එක් නීතියක් තෝරා පරීක්ෂා කර වෙන වෙනම සුරකින්න.","Select a rule to replace the editor draft. Review and save each separately. Saved rules may run when Auto-Pilot is enabled.")}</p>
        {voiceDrafts.map(r=><button key={r.operator} disabled={busy} className="tn-button mr-2 mt-2" onClick={()=>{notify("");setMode("blocks");setValidation(null);applyPreset({...r,threshold:String(r.threshold)})}}>Load · {r.operator} {r.threshold} °C → Fan {r.action}</button>)}
      </div>}
      {notice&&<p role="status">{notice}</p>}
      {/* Studio Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FBC943] to-[#F59E0B] text-[#142921] flex items-center justify-center shadow-md">
            <Blocks className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-[#142921]">
              {t("බ්ලොක් කෝඩින් ස්ටුඩියෝ සහ AI තීරණ පරීක්ෂකය", "Visual Block Coding Studio & AI Validator")}
            </h3>
            <p className="text-xs text-[#5E7368]">
              {greenhouse
                ? `${greenhouse.crop} (${t(`දින ${greenhouse.growth_day}`, `Day ${greenhouse.growth_day}`)}) • ${t("ඔබ හදන නීතිය හරිද වැරදිද AI මොඩලයෙන් පරීක්ෂා වේ", "Every block rule is verified against the crop AI model")}`
                : t("පළමුව හරිතාගාරයක් එක් කරන්න", "Add a greenhouse first to build rules")}
            </p>
          </div>
        </div>

        <div className="flex gap-1 bg-[#EFF3F1] p-1 rounded-full border border-[#DCE6E0]">
          <button onClick={() => setMode("blocks")} className={`px-4 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition ${mode === "blocks" ? "bg-[#1B4332] text-white shadow" : "text-[#4D6357]"}`}>
            <Blocks className="w-3.5 h-3.5" /> {t("බ්ලොක්ස්", "Visual Blocks")}
          </button>
          <button onClick={() => setMode("code")} className={`px-4 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition ${mode === "code" ? "bg-[#1B4332] text-white shadow" : "text-[#4D6357]"}`}>
            <Code2 className="w-3.5 h-3.5" /> {t("කෝඩ් එක", "Manual Code")}
          </button>
        </div>
      </div>

      {mode === "blocks" ? (
        <>
          {/* Quick Commercial Block Templates */}
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span className="text-[11px] font-bold text-[#5E7368] uppercase tracking-wider mr-1">
              {t("ඉක්මන් ආකෘති:", "Quick Templates:")}
            </span>
            {PRESETS.map((p, idx) => (
              <button
                key={idx}
                onClick={() => applyPreset(p)}
                disabled={!greenhouse}
                className={`px-3 py-1 rounded-full text-[11px] font-bold border transition hover:scale-[1.02] disabled:opacity-40 ${p.color}`}
              >
                + {t(p.label_si, p.label_en)}
              </button>
            ))}
          </div>

          {/* Interactive Scratch/Blockly Style Visual Workspace */}
          <div className="rounded-3xl p-4 sm:p-5 mb-5 border border-[#D5DFD9] bg-[radial-gradient(#cbd8d0_1px,transparent_1px)] [background-size:16px_16px] bg-[#F7FAF8]">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#2D6A4F] mb-3 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
              {t("නව බ්ලොක් නීතියක් සාදන්න (IF → THEN)", "Build New Automation Block Chain (IF → THEN)")}
            </p>

            {/* Interlocking Visual Block Row */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* WHEN / SENSOR BLOCK (Blue) */}
              <div className="flex items-center gap-2 bg-[#1D4ED8] text-white pl-3.5 pr-2 py-2 rounded-2xl shadow-md border-b-4 border-[#1E3A8A]">
                <span className="text-[11px] font-black tracking-wider uppercase bg-white/20 px-2 py-0.5 rounded-lg">WHEN</span>
                <SensorIcon sensor={draft.sensor} />
                <select
                  value={draft.sensor}
                  onChange={(e) => setDraft({ ...draft, sensor: e.target.value })}
                  className="bg-white text-[#142921] text-xs font-bold px-2.5 py-1.5 rounded-xl outline-none cursor-pointer"
                >
                  <option value="Temperature">{t("උෂ්ණත්වය (°C)", "Temperature (°C)")}</option>
                  <option value="Water Level">{t("ජලය / තෙතමනය (%)", "Water / Moisture (%)")}</option>
                  <option value="Light">{t("ආලෝකය (Lux)", "Light (Lux)")}</option>
                </select>
              </div>

              <ArrowRight className="w-4 h-4 text-[#5E7368] hidden sm:block" />

              {/* CONDITION BLOCK (Amber) */}
              <div className="flex items-center gap-2 bg-[#D97706] text-white pl-3 pr-2 py-2 rounded-2xl shadow-md border-b-4 border-[#92400E]">
                <span className="text-[11px] font-black tracking-wider uppercase bg-white/20 px-2 py-0.5 rounded-lg">IS</span>
                <select
                  value={draft.operator}
                  onChange={(e) => setDraft({ ...draft, operator: e.target.value })}
                  className="bg-white text-[#142921] text-xs font-black px-2 py-1.5 rounded-xl outline-none w-12 text-center"
                >
                  <option value=">">&gt;</option>
                  <option value="<">&lt;</option>
                  <option value="=">=</option>
                </select>
                <input
                  type="number"
                  step="0.5"
                  value={draft.threshold}
                  onChange={(e) => setDraft({ ...draft, threshold: e.target.value })}
                  className="bg-white text-[#142921] text-xs font-extrabold px-2.5 py-1.5 rounded-xl outline-none w-24"
                />
                <span className="text-xs font-extrabold pr-1">{UNITS[draft.sensor]}</span>
              </div>

              <ArrowRight className="w-4 h-4 text-[#5E7368] hidden sm:block" />

              {/* ACTION / ACTUATOR BLOCK (Forest Emerald) */}
              <div className="flex items-center gap-2 bg-[#1B4332] text-white pl-3.5 pr-2 py-2 rounded-2xl shadow-md border-b-4 border-[#0D2218]">
                <span className="text-[11px] font-black tracking-wider uppercase bg-[#FBC943] text-[#142921] px-2 py-0.5 rounded-lg">DO</span>
                <Cpu className="w-3.5 h-3.5 text-[#FBC943]" />
                <select
                  value={draft.device}
                  onChange={(e) => setDraft({ ...draft, device: e.target.value, action: e.target.value === "SERVO" ? "90" : "ON" })}
                  className="bg-white text-[#142921] text-xs font-bold px-2.5 py-1.5 rounded-xl outline-none cursor-pointer"
                >
                  <option value="Y0_FAN">Y0 Cooling Fan</option>
                  <option value="Y1_PUMP">Y1 Water Pump</option>
                  <option value="Y2_FERT">Y2 Fertigation</option>
                  <option value="Y3_AUX">Y3 Grow Light</option>
                  <option value="SERVO">Shade Net Servo</option>
                </select>
                <select
                  value={draft.action}
                  onChange={(e) => setDraft({ ...draft, action: e.target.value })}
                  className="bg-[#E2F4EA] text-[#142921] text-xs font-extrabold px-2.5 py-1.5 rounded-xl outline-none cursor-pointer"
                >
                  {draft.device === "SERVO" ? (
                    <>
                      <option value="90">{t("වසන්න (90°)", "Close (90°)")}</option>
                      <option value="45">{t("අඩක් (45°)", "Half (45°)")}</option>
                      <option value="0">{t("අරින්න (0°)", "Open (0°)")}</option>
                    </>
                  ) : (
                    <>
                      <option value="ON">{t("ON කරන්න", "Turn ON")}</option>
                      <option value="OFF">{t("OFF කරන්න", "Turn OFF")}</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            {/* Action Buttons Row */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => checkAi(draft)}
                disabled={busy || !greenhouse}
                className="px-4 py-2 rounded-full bg-[#FBC943] hover:bg-[#f2be2e] text-[#142921] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {busy ? "..." : t("AI මොඩලයෙන් පරීක්ෂා කරන්න", "Check Decision with AI")}
              </button>

              <button
                onClick={saveRule}
                disabled={busy || !greenhouse}
                className="px-5 py-2 rounded-full bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                {t("රූල් එක සුරකින්න (Deploy)", "Save & Activate Block")}
              </button>
            </div>
          </div>

          {/* AI MODEL VERDICT CARD */}
          {validation && (
            <div className={`mb-5 rounded-3xl p-4 sm:p-5 border-2 flex flex-wrap items-center justify-between gap-4 shadow-sm ${
              validation.verdict === "CORRECT"
                ? "bg-[#E8F8EF] border-[#34D399] text-[#064E3B]"
                : validation.verdict === "WARNING"
                ? "bg-[#FFFBEB] border-[#FBBF24] text-[#78350F]"
                : "bg-[#FEF2F2] border-[#F87171] text-[#7F1D1D]"
            }`}>
              <div className="flex items-start gap-3 flex-1 min-w-[260px]">
                <div className="w-12 h-12 rounded-2xl bg-white/80 flex flex-col items-center justify-center shrink-0 shadow-sm">
                  {validation.verdict === "CORRECT" ? <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    : validation.verdict === "WARNING" ? <AlertTriangle className="w-5 h-5 text-amber-600" />
                    : <XCircle className="w-5 h-5 text-red-600" />}
                  <span className="text-[10px] font-black mt-0.5">{validation.score}%</span>
                </div>
                <div className="text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-black uppercase tracking-wide">
                      {t("AI විනිශ්චය:", "AI Verdict:")}{" "}
                      {validation.verdict === "CORRECT" ? t("නිවැරදියි (CORRECT)", "CORRECT")
                        : validation.verdict === "WARNING" ? t("අවවාදයයි (WARNING)", "WARNING")
                        : t("වැරදියි (INCORRECT)", "INCORRECT")}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/75 font-bold">{validation.engine}</span>
                  </div>
                  {lang === "si" && <p className="font-bold text-sm mt-1">{validation.message_si}</p>}
                  {lang === "en" && <p className="font-semibold text-xs opacity-85 mt-0.5">{validation.message_en}</p>}
                  <p className="text-[11px] font-semibold mt-1.5 opacity-90">
                    {lang === "en" ? validation.optimal_info_en : validation.optimal_info_si}
                  </p>
                </div>
              </div>

              {validation.suggested_rule && (
                <button
                  onClick={applyFix}
                  className="px-4 py-2.5 rounded-full bg-[#142921] hover:bg-[#1B4332] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow transition shrink-0"
                >
                  <Wrench className="w-3.5 h-3.5 text-[#FBC943]" />
                  {t("AI නිවැරදි අගය යොදන්න", "Apply AI Recommended Fix")}
                </button>
              )}
            </div>
          )}

          {/* Active Saved Block Pipelines */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#4D6357]">
                {t(`දැනට සක්‍රීය බ්ලොක් නීති (${rules.length})`, `Active Automation Blocks (${rules.length})`)}
              </h4>
            </div>

            {rules.length === 0 ? (
              <div className="text-xs text-[#5E7368] text-center py-6 bg-[#F8FAF9] rounded-2xl border border-dashed border-[#D5DFD9]">
                {t("තවම සක්‍රීය නීති නොමැත. ඉහළින් බ්ලොක් එකක් සාදා සුරකින්න.", "No active rules yet. Build a block above and save it.")}
              </div>
            ) : (
              <div className="space-y-2.5">
                {rules.map((r) => {
                  const v = r.validation;
                  return (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl bg-[#F8FAF9] border border-[#E2EAE5] hover:border-[#2D6A4F]/50 transition"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#1D4ED8] text-white font-bold shadow-sm">
                          <SensorIcon sensor={r.sensor} /> {r.sensor}
                        </span>
                        <span className="px-2.5 py-1 rounded-xl bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D] font-black">
                          {r.operator} {r.threshold} {r.unit}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#6D8277]" />
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#1B4332] text-white font-bold shadow-sm">
                          <Cpu className="w-3 h-3 text-[#FBC943]" /> {r.device} → {r.action}
                        </span>
                        {v && (
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold ${
                              v.verdict === "CORRECT" ? "bg-emerald-100 text-emerald-800"
                              : v.verdict === "WARNING" ? "bg-amber-100 text-amber-800"
                              : "bg-red-100 text-red-700"
                            }`}
                            title={lang === "en" ? v.message_en : v.message_si}
                          >
                            AI {v.score}% • {v.verdict}
                          </span>
                        )}
                      </div>

                      <button
                        onClick={() => api.deleteRule(greenhouse.id, r.id).then(onRulesChanged)}
                        className="p-1.5 text-red-500 hover:bg-red-50 rounded-full transition"
                        title="Delete rule"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="relative">
          <button
            onClick={copyCode}
            className="absolute top-3 right-3 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold inline-flex items-center gap-1"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
          <textarea
            readOnly
            value={codeText}
            rows={11}
            className="w-full font-mono text-xs bg-[#0D2218] text-emerald-200 p-4 rounded-2xl outline-none border border-[#1B4332]"
          />
        </div>
      )}
    </div>
  );
}