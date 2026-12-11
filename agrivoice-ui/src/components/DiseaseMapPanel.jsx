import React, { useState } from "react";
import {
  Bug, MapPin, RefreshCw, Upload, AlertTriangle, CheckCircle2,
  WifiOff, FlaskConical, RotateCcw, Sparkles, ShieldAlert, Compass
} from "lucide-react";
import { API_BASE, api } from "../services/api";

export default function DiseaseMapPanel({
  greenhouse,
  towers,
  diseaseAlerts,
  fertigation,
  onRefresh,
  lang,
  t,
}) {
  const [selectedKey, setSelectedKey] = useState(towers[0]?.zone_key || "CAM1_T1_T3_Outer");
  const [autoAdjustFert, setAutoAdjustFert] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [banner, setBanner] = useState("");

  const selected = towers.find((x) => x.zone_key === selectedKey) || towers[0] || null;
  const activeOverride = fertigation?.disease_override;

  const handleFullScan = async () => {
    if (!greenhouse) return;
    setScanning(true);
    setBanner(t("මුළු හරිතාගාරයේම කැමරා 6 ස්කෑන් වෙමින් පවතී...", "Scanning all 6 greenhouse cameras..."));
    const res = await api.scanVision("ALL", greenhouse.crop, greenhouse.id, autoAdjustFert);
    setScanning(false);
    if (res.ok && res.data?.reachable_count > 0) {
      setBanner(t(`කැමරා ${res.data.reachable_count}/6 ස්කෑන් අවසන්!`, `Scanned ${res.data.reachable_count}/6 cameras!`));
    } else {
      setBanner(t("ESP32-CAM සම්බන්ධ නැත — ඕනෑම කලාපයකට ඡායාරූපයක් Upload කර AI රෝග පරීක්ෂාව දැන්ම අත්හදා බලන්න.", "ESP32-CAMs offline — upload a plant photo to any zone on the map to test Disease AI."));
    }
    onRefresh();
  };

  const handleUpload = async (zoneKey, e) => {
    const file = e.target.files?.[0];
    if (!file || !greenhouse) return;
    setSelectedKey(zoneKey);
    setScanning(true);
    setBanner(t("Universal Disease AI මොඩලයෙන් පත්‍රය පරීක්ෂා වෙමින් පවතී...", "Running Universal Disease AI diagnosis..."));
    const res = await api.uploadVisionPhoto(zoneKey, greenhouse.crop, file, greenhouse.id, autoAdjustFert);
    setScanning(false);
    e.target.value = "";
    if (res.ok) {
      setBanner(t("රෝග පරීක්ෂාව සහ සිතියම් යාවත්කාලීන කිරීම සම්පූර්ණයි!", "Disease scan & greenhouse map updated!"));
      onRefresh();
    } else {
      setBanner(res.error || "Upload failed");
    }
  };

  const handleApplyFert = async (zoneKey) => {
    if (!greenhouse) return;
    const res = await api.applyDiseaseFertilizer(greenhouse.id, zoneKey);
    setBanner(res.ok ? t(res.data.message_si, res.data.message_en) : (res.error || "Failed"));
    onRefresh();
  };

  const handleResetFert = async () => {
    if (!greenhouse) return;
    await api.resetDiseaseFertilizer(greenhouse.id);
    setBanner(t("පොහොර සැලැස්ම සාමාන්‍ය තත්ත්වයට පත් කළා.", "Fertilizer plan reset to standard crop schedule."));
    onRefresh();
  };

  return (
    <div className="space-y-5">
      {/* Top Control Header */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-[#E6ECE8]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#DC2626] to-[#F59E0B] text-white flex items-center justify-center shadow-md">
              <Bug className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#142921]">
                {t("තුරුනෙට් ලෙඩ රෝග හඳුනාගැනීමේ AI සහ හරිතාගාර සිතියම", "ThuruNet Universal Disease AI & Greenhouse Map")}
              </h2>
              <p className="text-xs text-[#5E7368]">
                {t(
                  "මුළු හරිතාගාරයම ස්කෑන් කර ඕනෑම රෝගයක්/පළිබෝධයක් හඳුනාගෙන සිතියමේ පෙන්වා පොහොර ස්වයංක්‍රීයව Adjust කරයි",
                  "Scans every zone to detect any disease/pest/deficiency, pinpoints hotspots on the map, and auto-adjusts fertigation"
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#F3F6F4] border border-[#D5DFD9] text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={autoAdjustFert}
                onChange={(e) => setAutoAdjustFert(e.target.checked)}
                className="accent-[#1B4332]"
              />
              {t("රෝග අනුව පොහොර Auto-Adjust", "Auto-Adjust Fertilizer")}
            </label>

            <button
              onClick={handleFullScan}
              disabled={scanning || !greenhouse}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-extrabold shadow transition disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${scanning ? "animate-spin" : ""}`} />
              {scanning ? t("ස්කෑන් වෙමින්...", "Scanning...") : t("මුළු හරිතාගාරයම ස්කෑන් කරන්න", "Scan Full Greenhouse")}
            </button>
          </div>
        </div>

        {banner && (
          <div className="mt-4 px-4 py-2.5 rounded-2xl bg-[#E8F3ED] text-[#1B4332] text-xs font-bold flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" /> {banner}
          </div>
        )}
      </div>

      {/* Main Split: Left 2D Interactive Greenhouse Floor Map + Right Selected Zone Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT: 2D GREENHOUSE DISEASE FLOOR MAP */}
        <div className="lg:col-span-7 bg-[#0D2218] text-white rounded-3xl p-5 sm:p-6 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Compass className="w-5 h-5 text-[#FBC943]" />
              <h3 className="text-base font-extrabold">
                {t("2D හරිතාගාර රෝග සිතියම (Floor Map)", "2D Greenhouse Disease Floor Map")}
              </h3>
            </div>
            <div className="flex flex-wrap gap-2 text-[10px] font-bold">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-400" /> {t("නිරෝගී", "Healthy")}</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> {t("අවවාද", "Warning")}</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" /> {t("අවදානම්", "Critical")}</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-gray-500" /> {t("නැත", "N/C")}</span>
            </div>
          </div>

          {/* Physical Greenhouse Structure Frame */}
          <div className="rounded-3xl border-2 border-emerald-500/40 bg-[#122D21] p-4 relative">
            <div className="text-center text-[10px] font-extrabold uppercase tracking-widest text-emerald-300/80 mb-3 pb-2 border-b border-white/10">
              ▲ {t("උතුර — Cooling Pads & Exhaust Fan (Y0)", "NORTH — Cooling Pads & Exhaust Fan (Y0)")} ▲
            </div>

            {/* 2 Columns x 3 Rows Physical Grow Zones */}
            <div className="grid grid-cols-2 gap-3.5 relative">
              {/* Center Walking Aisle Label */}
              <div className="hidden sm:flex pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 items-center">
                <span className="bg-[#0D2218]/90 text-[9px] font-bold tracking-widest uppercase text-emerald-300/60 px-1.5 py-3 rounded-full [writing-mode:vertical-rl]">
                  AISLE
                </span>
              </div>

              {towers.map((tw) => {
                const isSel = selected?.zone_key === tw.zone_key;
                const infected = tw.connected && !tw.is_healthy;
                const critical = infected && tw.urgency === "CRITICAL";
                const cardStyle = !tw.connected
                  ? "bg-white/5 border-dashed border-white/20 text-white/70"
                  : tw.is_healthy
                  ? "bg-emerald-500/15 border-emerald-400/60 text-white"
                  : critical
                  ? "bg-red-500/20 border-red-400 text-white"
                  : "bg-amber-500/20 border-amber-400 text-white";

                return (
                  <div
                    key={tw.id}
                    onClick={() => setSelectedKey(tw.zone_key)}
                    className={`relative cursor-pointer rounded-2xl p-3.5 border-2 min-h-[128px] flex flex-col justify-between transition-all ${cardStyle} ${
                      isSel ? "ring-2 ring-[#FBC943] scale-[1.01]" : "hover:border-white/50"
                    }`}
                  >
                    {/* Exact Infection Hotspot Pin inside the Zone */}
                    {infected && (
                      <div
                        style={{ left: `${tw.hotspot_x || 50}%`, top: `${tw.hotspot_y || 50}%` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none z-10"
                      >
                        <span className="flex h-6 w-6 items-center justify-center">
                          <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${critical ? "bg-red-500" : "bg-amber-400"}`} />
                          <MapPin className={`relative w-5 h-5 drop-shadow ${critical ? "text-red-400" : "text-amber-300"}`} />
                        </span>
                      </div>
                    )}

                    <div className="flex items-start justify-between gap-1 relative z-20">
                      <div>
                        <span className="text-[10px] font-black uppercase tracking-wider text-[#FBC943]">
                          {tw.id} • {t(tw.sector_si, tw.sector_en)}
                        </span>
                        <p className="text-xs font-extrabold mt-0.5">{tw.name}</p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        !tw.connected ? "bg-white/10 text-white/60"
                        : tw.is_healthy ? "bg-emerald-400 text-[#0D2218]"
                        : critical ? "bg-red-500 text-white"
                        : "bg-amber-400 text-[#0D2218]"
                      }`}>
                        {!tw.connected ? t("නැත", "N/C") : tw.is_healthy ? `${tw.health}%` : `${tw.severity_percent}%`}
                      </span>
                    </div>

                    <div className="relative z-20 mt-2">
                      <p className="text-[11px] font-bold truncate">
                        {!tw.connected
                          ? t("කැමරාව සම්බන්ධ නැත", "Camera Not Connected")
                          : tw.is_healthy
                          ? t("නිරෝගී වගාවකි", "Healthy Canopy")
                          : (lang === "en" ? tw.disease_name_en : tw.disease_name_si)}
                      </p>
                      {infected && (
                        <p className="text-[10px] text-amber-200 mt-0.5">
                          {t("ආසාදිත ස්ථානය:", "Spot:")} {tw.affected_area} ({tw.hotspot_x}%, {tw.hotspot_y}%)
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="text-center text-[10px] font-extrabold uppercase tracking-widest text-emerald-300/80 mt-3 pt-2 border-t border-white/10">
              ▼ {t("දකුණ — පිවිසුම & Fertigation Tank (Y1 / Y2)", "SOUTH — Entrance & Fertigation Tank (Y1 / Y2)")} ▼
            </div>
          </div>
        </div>

        {/* RIGHT: SELECTED ZONE PATHOLOGY INSPECTOR + PHOTO UPLOAD */}
        <div className="lg:col-span-5 bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-[#E6ECE8] flex flex-col justify-between gap-4">
          {selected && (
            <>
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <span className="text-[11px] font-extrabold uppercase text-[#2D6A4F]">
                      {selected.camUrl} • {t(selected.sector_si, selected.sector_en)}
                    </span>
                    <h3 className="text-lg font-extrabold text-[#142921]">{selected.name}</h3>
                  </div>

                  <label className="px-3.5 py-2 rounded-full bg-[#FBC943] hover:bg-[#f2be2e] text-[#142921] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm">
                    <Upload className="w-3.5 h-3.5" />
                    {t("පත්‍ර ඡායාරූපයක් Upload", "Upload Leaf Photo")}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUpload(selected.zone_key, e)} />
                  </label>
                </div>

                {/* Captured Image with Disease Hotspot Marker */}
                {selected.image_url ? (
                  <div className="relative rounded-2xl overflow-hidden border border-[#DCE6E0] h-44 bg-black">
                    <img src={`${API_BASE}${selected.image_url}`} alt={selected.name} className="w-full h-full object-cover" />
                    {!selected.is_healthy && (
                      <div
                        style={{ left: `${selected.hotspot_x || 50}%`, top: `${selected.hotspot_y || 50}%` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full border-2 border-red-500 bg-red-500/25 flex items-center justify-center animate-pulse"
                      >
                        <div className="w-2.5 h-2.5 rounded-full bg-red-500" />
                      </div>
                    )}
                    <span className="absolute bottom-2 left-2 px-2.5 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-bold">
                      {selected.engine} • {selected.timestamp}
                    </span>
                  </div>
                ) : (
                  <div className="h-36 rounded-2xl bg-[#F3F6F4] border border-dashed border-[#C7D6CD] flex flex-col items-center justify-center text-center p-4 text-[#5E7368] text-xs">
                    <WifiOff className="w-6 h-6 mb-1.5 opacity-60" />
                    <p className="font-bold">{t("කැමරාව සම්බන්ධ කර නැත", "Camera Not Connected")}</p>
                    <p className="text-[11px] mt-0.5">{t("ඉහළ Upload බොත්තමෙන් ඕනෑම රෝගී පත්‍රයක ඡායාරූපයක් දී AI පරීක්ෂාව කරන්න.", "Upload any plant photo above to run Universal Disease AI.")}</p>
                  </div>
                )}

                {/* Diagnosis Details & Action Steps */}
                {selected.connected && (
                  <div className="mt-4 space-y-3 text-xs">
                    <div className={`p-3.5 rounded-2xl border ${selected.is_healthy ? "bg-[#E8F8EF] border-emerald-300 text-emerald-950" : "bg-red-50 border-red-200 text-red-950"}`}>
                      <div className="flex justify-between items-center font-extrabold">
                        <span>{t(selected.disease_name_si, selected.disease_name_en)}</span>
                        <span className="px-2 py-0.5 rounded-full bg-white text-[10px]">
                          {selected.category} • {selected.confidence}%
                        </span>
                      </div>
                      <p className="mt-1 opacity-85">{t(selected.symptoms_si, selected.symptoms_en)}</p>
                    </div>

                    {/* Step-by-Step Treatment Alert Actions */}
                    <div className="bg-[#F8FAF9] rounded-2xl p-3.5 border border-[#E2EAE5]">
                      <p className="font-extrabold text-[#1B4332] mb-1.5">
                        {t("වහාම ගත යුතු පියවර (Treatment Steps):", "Immediate Action Steps:")}
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-[11px] text-[#334B3F]">
                        {(lang === "en" ? selected.action_steps_en : selected.action_steps_si)?.map((step, idx) => (
                          <li key={idx} className="font-medium">{step}</li>
                        ))}
                      </ul>
                    </div>

                    {/* Disease-Driven Fertilizer Adjustment Box */}
                    {selected.fertilizer_adjustment?.adjustment_needed && (
                      <div className="bg-[#FFFBEB] rounded-2xl p-3.5 border border-[#FCD34D]">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="font-extrabold text-[#92400E] flex items-center gap-1.5">
                            <FlaskConical className="w-4 h-4" />
                            {t("රෝගයට අනුව පොහොර වෙනස් කිරීම", "Disease-Based Fertilizer Adjustment")}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-white text-[10px] font-black text-[#92400E]">
                            x{selected.fertilizer_adjustment.alberts_multiplier} • {selected.fertilizer_adjustment.npk_override}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold text-[#78350F]">
                          {t(selected.fertilizer_adjustment.supplement_si, selected.fertilizer_adjustment.supplement_en)}
                        </p>
                        <p className="text-[10px] text-[#92400E]/80 mt-0.5">
                          {t(selected.fertilizer_adjustment.reason_si, selected.fertilizer_adjustment.reason_en)}
                        </p>
                        <button
                          onClick={() => handleApplyFert(selected.zone_key)}
                          className="mt-2.5 w-full py-2 rounded-full bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-extrabold transition"
                        >
                          {t("මෙම පොහොර සැලැස්ම හරිතාගාරයට යොදවන්න", "Apply Adjusted Fertilizer Plan Now")}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom Split: Active Adjusted Fertilizer Comparison + All Disease Alerts Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Active Fertilizer Status Card */}
        <div className="lg:col-span-5 bg-white rounded-3xl p-5 shadow-sm border border-[#E6ECE8]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-bold text-[#142921] flex items-center gap-1.5">
              <FlaskConical className="w-4 h-4 text-[#2D6A4F]" />
              {t("දැනට ක්‍රියාත්මක පොහොර සැලැස්ම", "Active Adjusted Fertigation Plan")}
            </h3>
            {activeOverride && (
              <button
                onClick={handleResetFert}
                className="px-3 py-1 rounded-full bg-gray-100 hover:bg-gray-200 text-xs font-bold inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> {t("සාමාන්‍ය තත්ත්වයට", "Reset")}
              </button>
            )}
          </div>

          {fertigation ? (
            <div className="space-y-3 text-xs">
              {activeOverride && (
                <div className="p-3 rounded-2xl bg-[#FEF3C7] border border-[#FCD34D] text-[#78350F] font-bold">
                  {t(`රෝග පාලනයට Adjust කර ඇත (${activeOverride.disease_si})`, `Disease Override Active (${activeOverride.disease_en})`)}
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="bg-[#F3F6F4] rounded-2xl p-2.5">
                  <span className="text-[10px] text-[#5E7368] block">{t("සාමාන්‍ය Albert's", "Base Albert's")}</span>
                  <b className="text-sm">{fertigation.base_alberts_grams ?? fertigation.daily_alberts_grams}g</b>
                </div>
                <div className="bg-[#E2F4EA] rounded-2xl p-2.5 text-[#1B4332]">
                  <span className="text-[10px] block">{t("Adjust කළ අගය", "Active Albert's")}</span>
                  <b className="text-sm">{fertigation.daily_alberts_grams}g/d</b>
                </div>
                <div className="bg-[#F3F6F4] rounded-2xl p-2.5">
                  <span className="text-[10px] text-[#5E7368] block">{t("දෛනික වාර", "Doses/Day")}</span>
                  <b className="text-sm">{fertigation.doses_per_day}x ({fertigation.grams_per_dose}g)</b>
                </div>
                <div className="bg-[#F3F6F4] rounded-2xl p-2.5">
                  <span className="text-[10px] text-[#5E7368] block">Target EC</span>
                  <b className="text-sm">{fertigation.target_ec_ms} mS</b>
                </div>
              </div>
              <div className="bg-[#F8FAF9] rounded-2xl p-3 border text-[11px]">
                <b>NPK:</b> {fertigation.npk_ratio} • <b>pH:</b> {fertigation.target_ph}
                <p className="mt-1 text-[#4D6357]">{t(fertigation.condition_note_si, fertigation.condition_note_en)}</p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#5E7368]">{t("හරිතාගාරයක් තෝරන්න.", "Select a greenhouse.")}</p>
          )}
        </div>

        {/* All Detected Disease Alerts Feed */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-5 shadow-sm border border-[#E6ECE8]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-bold text-[#142921] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-red-600" />
              {t(`හඳුනාගත් ලෙඩ රෝග දැනුම්දීම් (${diseaseAlerts.length})`, `Active Disease Alerts (${diseaseAlerts.length})`)}
            </h3>
          </div>

          {diseaseAlerts.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#E8F8EF] border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              {t("දැනට කිසිදු රෝගී කලාපයක් හඳුනාගෙන නොමැත. ස්කෑන් කර හෝ ඡායාරූපයක් Upload කර පරීක්ෂා කරන්න.", "No active disease alerts detected across scanned zones.")}
            </div>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {diseaseAlerts.map((al, i) => (
                <div
                  key={i}
                  onClick={() => setSelectedKey(al.zone_key)}
                  className={`cursor-pointer p-3.5 rounded-2xl border text-xs transition hover:shadow-sm ${
                    al.urgency === "CRITICAL" ? "bg-red-50 border-red-200 text-red-950" : "bg-amber-50 border-amber-200 text-amber-950"
                  }`}
                >
                  <div className="flex flex-wrap justify-between items-center gap-2 font-extrabold">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                      {t(al.title_si, al.title_en)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white text-[10px]">
                      {al.severity_percent}% • {al.urgency}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] font-semibold">{t(al.detail_si, al.detail_en)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}