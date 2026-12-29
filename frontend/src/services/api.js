export const API_BASE = import.meta.env.VITE_API_BASE_URL === "same-origin" ? window.location.origin : (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000");

async function req(path, opts = {}) {
  const token = localStorage.getItem("thurunet_token");
  const isFD = opts.body instanceof FormData;
  const headers = {
    ...(isFD ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(opts.headers || {}),
  };
  try {
    const r = await fetch(`${API_BASE}${path}`, { ...opts, headers });
    const data = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, status: r.status, data } : { ok: false, status: r.status, error: data.detail || `Error ${r.status}`, data };
  } catch {
    return { ok: false, status: 0, error: "ThuruNet Backend සම්බන්ධ නැත." };
  }
}

export const api = {
  growingNotes: (id,botanical,language)=>req(`/api/v1/greenhouses/${id}/growing-notes`,{method:"POST",body:JSON.stringify({botanical,language})}),
  expoDraft: (id,text)=>req(`/api/v1/greenhouses/${id}/expo/draft`,{method:"POST",body:JSON.stringify({text})}),
  getNetwork: id=>req(`/api/v1/greenhouses/${id}/network`),
  getLayout: id=>req(`/api/v1/greenhouses/${id}/layout`),
  saveLayout: (id,zones)=>req(`/api/v1/greenhouses/${id}/layout`,{method:"PUT",body:JSON.stringify({zones})}),
  getReports: (id,start,end)=>req(`/api/v1/greenhouses/${id}/reports?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`),
  addStock: (id,p)=>req(`/api/v1/greenhouses/${id}/stock`,{method:'POST',body:JSON.stringify(p)}),
  addTrade: (id,p)=>req(`/api/v1/greenhouses/${id}/trade`,{method:'POST',body:JSON.stringify(p)}),
  getVisionMode: id=>req(`/api/v1/vision/mode?greenhouse_id=${id}`),
  setVisionMode: (id,mode)=>req(`/api/v1/vision/mode?greenhouse_id=${id}`,{method:'POST',body:JSON.stringify({mode})}),
  login: (username, password) => req("/api/v1/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  register: (username, full_name, password) => req("/api/v1/auth/register", { method: "POST", body: JSON.stringify({ username, full_name, password }) }),
  getCrops: () => req("/api/v1/crops"),
  getGreenhouses: () => req("/api/v1/greenhouses"),
  createGreenhouse: (p) => req("/api/v1/greenhouses", { method: "POST", body: JSON.stringify(p) }),
  deleteGreenhouse: (id) => req(`/api/v1/greenhouses/${id}`, { method: "DELETE" }),
  setAutoPilot: (id, enabled) => req(`/api/v1/greenhouses/${id}/autopilot`, { method: "POST", body: JSON.stringify({ enabled }) }),
  syncEnvironmentNow: (id) => req(`/api/v1/greenhouses/${id}/sync-now`, { method: "POST" }),
  getTelemetry: (id) => req(`/api/v1/greenhouses/${id}/telemetry`),
  getHistory: (id) => req(`/api/v1/greenhouses/${id}/telemetry/history?limit=30`),
  setRelay: (id, channel, state) => req(`/api/v1/greenhouses/${id}/plc/relay`, { method: "POST", body: JSON.stringify({ channel, state }) }),
  setServo: (id, angle) => req(`/api/v1/greenhouses/${id}/plc/servo`, { method: "POST", body: JSON.stringify({ angle }) }),
  sendVoice: (id, transcript) => req(`/api/v1/greenhouses/${id}/voice`, { method: "POST", body: JSON.stringify({ transcript }) }),
  validateRule: (p) => req("/api/v1/blocks/validate", { method: "POST", body: JSON.stringify(p) }),
  getRules: (id) => req(`/api/v1/greenhouses/${id}/rules`),
  addRule: (id, p) => req(`/api/v1/greenhouses/${id}/rules`, { method: "POST", body: JSON.stringify(p) }),
  deleteRule: (id, rid) => req(`/api/v1/greenhouses/${id}/rules/${rid}`, { method: "DELETE" }),

  // Disease Detection AI, 2D Map & Auto Fertilizer Adjustment
  getVisionZones: (ghId) => req(`/api/v1/vision/zones${ghId ? `?greenhouse_id=${ghId}` : ""}`),
  scanVision: (zone = "ALL", crop = "Greenhouse Crop", ghId = null, autoFert = false) =>
    req(`/api/v1/vision/scan?zone=${encodeURIComponent(zone)}&crop=${encodeURIComponent(crop)}${ghId ? `&greenhouse_id=${ghId}` : ""}&auto_adjust_fert=${autoFert}`, { method: "POST" }),
  uploadVisionPhoto: (zoneKey, crop, file, ghId = null, autoFert = false) => {
    const fd = new FormData();
    fd.append("file", file);
    return req(`/api/v1/vision/upload-file/${encodeURIComponent(zoneKey)}?crop=${encodeURIComponent(crop)}${ghId ? `&greenhouse_id=${ghId}` : ""}&auto_adjust_fert=${autoFert}`, { method: "POST", body: fd });
  },
  applyDiseaseFertilizer: (greenhouse_id, zone_key) =>
    req("/api/v1/disease/apply-fertilizer", { method: "POST", body: JSON.stringify({ greenhouse_id, zone_key }) }),
  resetDiseaseFertilizer: (ghId) =>
    req(`/api/v1/disease/reset-fertilizer/${ghId}`, { method: "DELETE" }),
  getTasks: (id) => req(`/api/v1/tasks/history${id ? `?greenhouse_id=${id}` : ""}`),
};