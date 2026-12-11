import { PrivateImage } from "./PortalPages";
import React, { useState } from "react";
import { Camera, RefreshCw, Upload, ShieldCheck, AlertTriangle, WifiOff, Sparkles } from "lucide-react";
import { API_BASE } from "../services/api";

export default function VisionZonePanel({ towers, onScanZone, onScanAll, onUploadPhoto, scanningId, t }) {
  const [msg, setMsg] = useState("");

  const handleFile = async (zKey, e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setMsg(t(`${zKey} ඡායාරූපය AI මගින් පරීක්ෂා වෙමින්...`, `Analyzing uploaded photo for ${zKey}...`));
    const res = await onUploadPhoto(zKey, f);
    setMsg(res?.ok ? t(`${zKey} පරීක්ෂාව අවසන්!`, `${zKey} diagnosis complete!`) : res?.error || "Upload failed");
    e.target.value = "";
  };

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-[#E6ECE8]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <span className="w-10 h-10 rounded-2xl bg-[#E8F3ED] text-[#2D6A4F] flex items-center justify-center"><Camera className="w-5 h-5" /></span>
          <div>
            <h3 className="text-base font-bold text-[#142921]">{t("වගා කලාප කැමරා පද්ධතිය", "Growing Zone AI Vision")}</h3>
            <p className="text-xs text-[#5E7368]">{t("කැමරා ස්කෑන් කරන්න හෝ පත්‍ර ඡායාරූපයක් Upload කරන්න", "Scan live cameras or upload a plant leaf photo for diagnosis")}</p>
          </div>
        </div>
        <button onClick={onScanAll} disabled={scanningId === "ALL" || !towers.some(z=>z.camIp!=="Not assigned")} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1B4332] text-white text-xs font-bold">
          <RefreshCw className={`w-4 h-4 ${scanningId === "ALL" ? "animate-spin" : ""}`} />
          {t("සියලු කැමරා ස්කෑන්", "Scan All Cameras")}
        </button>
      </div>

      {msg && <div className="mb-3 px-4 py-2 rounded-2xl bg-[#F3F6F4] text-xs font-bold text-[#1B4332]">{msg}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {towers.map((tw) => (
          <div key={tw.id} className={`rounded-3xl p-4 border ${tw.connected ? "bg-[#F8FAF9] border-[#D5DFD9]" : "bg-[#FAFAFA] border-dashed border-[#D5DFD9]"}`}>
            <div className="flex items-start justify-between">
              <div><span className="text-[10px] font-bold text-[#2D6A4F]">{tw.camUrl} • {tw.kind || "Zone"}</span><h4 className="font-bold text-sm">{tw.name}</h4></div>
              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold ${!tw.connected ? "bg-gray-200 text-gray-600" : tw.status === "Optimal" ? "bg-[#E2F4EA] text-[#1B4332]" : "bg-red-100 text-red-700"}`}>
                {!tw.connected ? <WifiOff className="w-3 h-3" /> : tw.status === "Optimal" ? <ShieldCheck className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                {tw.connected ? `${tw.health}% ${tw.status}` : t("සම්බන්ධ කර නැත", "Not Connected")}
              </span>
            </div>
            {tw.image_url ? (
              <PrivateImage path={tw.image_url} alt={tw.name} className="mt-3 w-full h-28 object-cover rounded-2xl" />
            ) : (
              <div className="mt-3 h-20 rounded-2xl bg-[#EFF3F1] flex flex-col items-center justify-center text-[#6D8277] text-[11px]">
                <WifiOff className="w-4 h-4 mb-1" />{t("කැමරාව සම්බන්ධ නැත", "Camera Offline")}
              </div>
            )}
            <div className="mt-3 bg-white rounded-2xl p-2.5 border text-xs">
              <p className="font-bold flex items-center gap-1"><Sparkles className="w-3.5 h-3.5 text-[#2D6A4F]" /> {tw.diagnosis}</p>
              {tw.treatment_sinhala && <p className="text-[11px] text-[#4D6357] mt-1">{tw.treatment_sinhala}</p>}
            </div>
            <div className="mt-3 flex gap-2">
              <button onClick={() => onScanZone(tw.zone_key)} disabled={scanningId === tw.zone_key || tw.camIp === "Not assigned"} className="flex-1 py-1.5 rounded-full bg-[#1B4332] text-white text-[11px] font-bold">Live Scan</button>
              <label className="flex-1 py-1.5 rounded-full bg-[#E6ECE8] text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
                <Upload className="w-3 h-3" /> {t("ඡායාරූපයක්", "Upload")}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFile(tw.zone_key, e)} />
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}