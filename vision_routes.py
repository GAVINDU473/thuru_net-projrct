import json
import os
import sqlite3
import time
from datetime import datetime
from typing import Any, Dict, List, Optional

import requests
from dotenv import load_dotenv
from fastapi import APIRouter, File, HTTPException, Query, Request, UploadFile
from pydantic import BaseModel
from pymodbus.client import ModbusTcpClient

from disease_detector import analyze_plant_disease

load_dotenv()

router = APIRouter(prefix="/api/v1", tags=["ThuruNet Disease AI & Vision"])
DB_PATH = "agrivoice_production.db" if (not os.path.exists("thurunet_production.db") and os.path.exists("agrivoice_production.db")) else "thurunet_production.db"
PLC_IP = os.getenv("PLC_IP", "192.168.1.150")
PLC_PORT = int(os.getenv("PLC_PORT", "502"))

CAMERA_NODES: Dict[str, str] = {
    "CAM1_T1_T3_Outer": os.getenv("CAM1_URL", "http://192.168.1.161/capture"),
    "CAM2_T2_T4_Outer": os.getenv("CAM2_URL", "http://192.168.1.162/capture"),
    "CAM3_T5_T3_Outer": os.getenv("CAM3_URL", "http://192.168.1.163/capture"),
    "CAM4_T6_T4_Outer": os.getenv("CAM4_URL", "http://192.168.1.164/capture"),
    "CAM5_Center_Top":  os.getenv("CAM5_URL", "http://192.168.1.165/capture"),
    "CAM6_Center_Bot":  os.getenv("CAM6_URL", "http://192.168.1.166/capture"),
}

# Physical Greenhouse Floor Map Layout (2 Columns x 3 Rows: North -> Center -> South)
TOWER_META = [
    {"id": "T1", "zone_key": "CAM1_T1_T3_Outer", "name": "Tower #1", "camUrl": "CAM1", "sector_si": "උතුරු-බටහිර (NW)", "sector_en": "North-West (NW)", "row": 0, "col": 0},
    {"id": "T2", "zone_key": "CAM2_T2_T4_Outer", "name": "Tower #2", "camUrl": "CAM2", "sector_si": "උතුරු-නැගෙනහිර (NE)", "sector_en": "North-East (NE)", "row": 0, "col": 1},
    {"id": "T3", "zone_key": "CAM3_T5_T3_Outer", "name": "Tower #3", "camUrl": "CAM3", "sector_si": "මැද-බටහිර (CW)", "sector_en": "Center-West (CW)", "row": 1, "col": 0},
    {"id": "T4", "zone_key": "CAM4_T6_T4_Outer", "name": "Tower #4", "camUrl": "CAM4", "sector_si": "මැද-නැගෙනහිර (CE)", "sector_en": "Center-East (CE)", "row": 1, "col": 1},
    {"id": "T5", "zone_key": "CAM5_Center_Top",  "name": "Tower #5", "camUrl": "CAM5", "sector_si": "දකුණු-බටහිර (SW)", "sector_en": "South-West (SW)", "row": 2, "col": 0},
    {"id": "T6", "zone_key": "CAM6_Center_Bot",  "name": "Tower #6", "camUrl": "CAM6", "sector_si": "දකුණු-නැගෙනහිර (SE)", "sector_en": "South-East (SE)", "row": 2, "col": 1},
]

CAPTURE_DIR = os.path.join("static", "captures")
os.makedirs(CAPTURE_DIR, exist_ok=True)
latest_zone_reports: Dict[str, Any] = {}


def init_vision_db():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.execute("""CREATE TABLE IF NOT EXISTS vision_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT, zone_id TEXT NOT NULL, crop_name TEXT,
        growth_stage TEXT, estimated_age_days INTEGER DEFAULT 0, is_healthy INTEGER DEFAULT 1,
        severity_percent INTEGER DEFAULT 0, disease_or_deficiency TEXT, treatment_sinhala TEXT,
        recommended_plc_action TEXT, plc_feedback TEXT, engine TEXT, image_url TEXT,
        created_at TEXT NOT NULL, report_json TEXT)""")
    existing_cols = {r[1] for r in cur.execute("PRAGMA table_info(vision_logs)").fetchall()}
    if "report_json" not in existing_cols:
        cur.execute("ALTER TABLE vision_logs ADD COLUMN report_json TEXT")

    cur.execute("""CREATE TABLE IF NOT EXISTS task_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT, greenhouse_id INTEGER DEFAULT 0,
        title TEXT NOT NULL, channel TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL)""")

    cur.execute("""CREATE TABLE IF NOT EXISTS fertilizer_adjustments (
        greenhouse_id INTEGER PRIMARY KEY,
        active INTEGER NOT NULL DEFAULT 1,
        source_zone TEXT,
        disease_en TEXT,
        disease_si TEXT,
        alberts_multiplier REAL NOT NULL DEFAULT 1.0,
        dose_delta INTEGER NOT NULL DEFAULT 0,
        ec_delta REAL NOT NULL DEFAULT 0.0,
        npk_override TEXT,
        supplement_si TEXT,
        supplement_en TEXT,
        reason_si TEXT,
        reason_en TEXT,
        updated_at TEXT NOT NULL)""")
    conn.commit()
    conn.close()


def load_latest_reports():
    init_vision_db()
    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute("""SELECT zone_id, crop_name, growth_stage, estimated_age_days, is_healthy,
        severity_percent, disease_or_deficiency, treatment_sinhala, recommended_plc_action,
        plc_feedback, engine, image_url, created_at, report_json
        FROM vision_logs WHERE id IN (SELECT MAX(id) FROM vision_logs GROUP BY zone_id)""").fetchall()
    conn.close()
    for r in rows:
        if r[13]:
            try:
                latest_zone_reports[r[0]] = json.loads(r[13])
                continue
            except Exception:
                pass
        latest_zone_reports[r[0]] = {
            "zone_id": r[0], "status": "analyzed", "engine": r[10], "image_url": r[11],
            "timestamp": r[12], "plc_feedback": r[9],
            "diagnosis": {
                "plant_detected": True, "crop_name": r[1], "growth_stage": r[2],
                "estimated_age_days": r[3], "is_healthy": bool(r[4]), "severity_percent": r[5],
                "disease_name_en": r[6], "disease_name_si": r[6], "category": "Healthy" if r[4] else "Fungal",
                "confidence_percent": 80, "urgency": "NONE" if r[4] else "WARNING",
                "affected_area_location": "mid_canopy", "hotspot_x_pct": 50, "hotspot_y_pct": 50,
                "symptoms_si": r[7], "symptoms_en": r[6],
                "action_steps_si": [r[7]] if r[7] else [], "action_steps_en": [],
                "recommended_plc_action": r[8],
                "fertilizer_adjustment": {"adjustment_needed": False, "alberts_multiplier": 1.0, "dose_delta_per_day": 0, "ec_delta_ms": 0.0},
            },
        }


load_latest_reports()


def log_task(title: str, channel: str, status: str = "Completed", greenhouse_id: int = 0):
    try:
        conn = sqlite3.connect(DB_PATH)
        cols = {row[1] for row in conn.execute("PRAGMA table_info(task_history)").fetchall()}
        ts = datetime.now().strftime("%Y-%m-%d %H:%M")
        if "greenhouse_id" in cols:
            conn.execute("INSERT INTO task_history (greenhouse_id, title, channel, status, created_at) VALUES (?,?,?,?,?)", (greenhouse_id, title, channel, status, ts))
        else:
            conn.execute("INSERT INTO task_history (title, channel, status, created_at) VALUES (?,?,?,?)", (title, channel, status, ts))
        conn.commit()
        conn.close()
    except Exception:
        pass


def get_active_fert_override(greenhouse_id: int) -> Optional[Dict[str, Any]]:
    init_vision_db()
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    row = conn.execute("SELECT * FROM fertilizer_adjustments WHERE greenhouse_id=? AND active=1", (greenhouse_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


def save_fert_override(greenhouse_id: int, zone_id: str, diag: Dict[str, Any]):
    adj = diag.get("fertilizer_adjustment") or {}
    if not adj.get("adjustment_needed"):
        return None
    init_vision_db()
    conn = sqlite3.connect(DB_PATH)
    ts = datetime.now().strftime("%Y-%m-%d %H:%M")
    conn.execute("""INSERT INTO fertilizer_adjustments (
            greenhouse_id, active, source_zone, disease_en, disease_si,
            alberts_multiplier, dose_delta, ec_delta, npk_override,
            supplement_si, supplement_en, reason_si, reason_en, updated_at
        ) VALUES (?,1,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(greenhouse_id) DO UPDATE SET
            active=1, source_zone=excluded.source_zone, disease_en=excluded.disease_en,
            disease_si=excluded.disease_si, alberts_multiplier=excluded.alberts_multiplier,
            dose_delta=excluded.dose_delta, ec_delta=excluded.ec_delta, npk_override=excluded.npk_override,
            supplement_si=excluded.supplement_si, supplement_en=excluded.supplement_en,
            reason_si=excluded.reason_si, reason_en=excluded.reason_en, updated_at=excluded.updated_at""",
        (
            greenhouse_id, zone_id, diag.get("disease_name_en", ""), diag.get("disease_name_si", ""),
            float(adj.get("alberts_multiplier", 1.0)), int(adj.get("dose_delta_per_day", 0)),
            float(adj.get("ec_delta_ms", 0.0)), adj.get("npk_override"),
            adj.get("supplement_si", ""), adj.get("supplement_en", ""),
            adj.get("reason_si", ""), adj.get("reason_en", ""), ts,
        ),
    )
    conn.commit()
    conn.close()
    log_task(f"Disease Fertilizer Adjusted ({diag.get('disease_name_en')} -> x{adj.get('alberts_multiplier')})", "FERT_AI", "Applied", greenhouse_id)
    return get_active_fert_override(greenhouse_id)


def get_active_disease_alerts() -> List[Dict[str, Any]]:
    """Returns formatted Sinhala+English alerts for every unhealthy greenhouse zone."""
    alerts = []
    meta_by_key = {m["zone_key"]: m for m in TOWER_META}
    for zkey, rep in latest_zone_reports.items():
        d = rep.get("diagnosis")
        if not d or d.get("is_healthy", True):
            continue
        meta = meta_by_key.get(zkey, {"name": zkey, "sector_si": zkey, "sector_en": zkey})
        steps_si = d.get("action_steps_si") or []
        steps_en = d.get("action_steps_en") or []
        alerts.append({
            "zone_key": zkey,
            "tower_name": meta["name"],
            "sector_si": meta["sector_si"],
            "sector_en": meta["sector_en"],
            "severity": "critical" if d.get("urgency") == "CRITICAL" else "warning",
            "urgency": d.get("urgency", "WARNING"),
            "severity_percent": d.get("severity_percent", 0),
            "category": d.get("category", "Fungal"),
            "title_si": f"රෝග අනතුරු ඇඟවීම ({meta['name']} • {meta['sector_si']}): {d.get('disease_name_si')}",
            "title_en": f"Disease Alert ({meta['name']} • {meta['sector_en']}): {d.get('disease_name_en')}",
            "detail_si": steps_si[0] if steps_si else d.get("symptoms_si", ""),
            "detail_en": steps_en[0] if steps_en else d.get("symptoms_en", ""),
            "action_steps_si": steps_si,
            "action_steps_en": steps_en,
            "fertilizer_adjustment": d.get("fertilizer_adjustment"),
            "timestamp": rep.get("timestamp"),
        })
    return sorted(alerts, key=lambda x: x["severity_percent"], reverse=True)


def trigger_plc_from_ai(action: str, age_days: int, is_healthy: bool, plc_ip: Optional[str] = None) -> str:
    ip = plc_ip or os.getenv("PLC_IP", PLC_IP)
    mb = ModbusTcpClient(ip, port=PLC_PORT, timeout=2)
    if not mb.connect():
        return f"PLC සම්බන්ධ නැත ({ip})"
    try:
        mb.write_register(address=1, value=max(0, age_days))
        mb.write_register(address=2, value=0 if is_healthy else 1)
        if action == "FAN_ON_REDUCE_HUMIDITY": mb.write_coil(address=0, value=True); return "Y0 Cooling Fan ON"
        if action == "WATER_PUMP_ON": mb.write_coil(address=1, value=True); return "Y1 Water Pump ON"
        if action == "FERTILIZER_CHECK": mb.write_coil(address=2, value=True); return "Y2 Fertigation Check ON"
        if action == "SHADE_CLOSE": mb.write_register(address=0, value=90); return "Shade Net 90° Closed"
        return "PLC Synced"
    finally:
        mb.close()


def run_vision_pipeline(
    image_bytes: bytes,
    zone_id: str,
    crop_hint: str = "Greenhouse Crop",
    plc_ip: Optional[str] = None,
    greenhouse_id: Optional[int] = None,
    auto_adjust_fert: bool = True,
):
    with open(os.path.join(CAPTURE_DIR, f"{zone_id}.jpg"), "wb") as f:
        f.write(image_bytes)

    analysis = analyze_plant_disease(image_bytes, zone_id=zone_id, crop_hint=crop_hint)
    if not analysis.get("ok"):
        rep = {
            "zone_id": zone_id, "status": "skipped", "reason": analysis.get("error", "Skipped"),
            "image_url": f"/static/captures/{zone_id}.jpg?t={int(time.time())}",
            "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"), "engine": "Edge Filter",
        }
        latest_zone_reports[zone_id] = rep
        return rep

    diag = analysis["result"]
    engine = analysis["engine"]
    fb = trigger_plc_from_ai(diag["recommended_plc_action"], diag["estimated_age_days"], diag["is_healthy"], plc_ip)

    # Auto-apply fertilizer adjustment if disease detected and greenhouse_id provided
    applied_override = None
    if auto_adjust_fert and greenhouse_id and not diag["is_healthy"]:
        applied_override = save_fert_override(greenhouse_id, zone_id, diag)

    rep = {
        "zone_id": zone_id, "status": "analyzed", "engine": engine,
        "image_url": f"/static/captures/{zone_id}.jpg?t={int(time.time())}",
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
        "plc_feedback": fb, "diagnosis": diag, "fertilizer_applied": bool(applied_override),
    }
    latest_zone_reports[zone_id] = rep

    try:
        conn = sqlite3.connect(DB_PATH)
        conn.execute("""INSERT INTO vision_logs (
            zone_id, crop_name, growth_stage, estimated_age_days, is_healthy, severity_percent,
            disease_or_deficiency, treatment_sinhala, recommended_plc_action, plc_feedback,
            engine, image_url, created_at, report_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", (
            zone_id, diag["crop_name"], diag["growth_stage"], diag["estimated_age_days"], int(diag["is_healthy"]),
            diag["severity_percent"], diag["disease_name_en"],
            " | ".join(diag.get("action_steps_si", [])), diag["recommended_plc_action"], fb,
            engine, rep["image_url"], rep["timestamp"], json.dumps(rep, ensure_ascii=False),
        ))
        conn.commit(); conn.close()
        log_task(f"Disease AI ({zone_id}): {diag['disease_name_en']}", zone_id, "Healthy" if diag["is_healthy"] else diag["urgency"], greenhouse_id or 0)
    except Exception:
        pass
    return rep


def _resolve_zone(zone: str) -> Optional[str]:
    if zone in CAMERA_NODES: return zone
    for m in TOWER_META:
        if zone.upper() in (m["id"], m["camUrl"]): return m["zone_key"]
    return None


class ApplyFertReq(BaseModel):
    greenhouse_id: int
    zone_key: str


@router.post("/vision/upload")
async def upload_cam(request: Request, zone_id: str = "CAM1_T1_T3_Outer", greenhouse_id: Optional[int] = None):
    body = await request.body()
    if not body: raise HTTPException(400, "Empty JPEG")
    return run_vision_pipeline(body, zone_id=zone_id, greenhouse_id=greenhouse_id)


@router.post("/vision/upload-file/{zone_id}")
async def upload_photo(
    zone_id: str,
    crop: str = "Greenhouse Crop",
    greenhouse_id: Optional[int] = None,
    auto_adjust_fert: bool = True,
    file: UploadFile = File(...),
):
    content = await file.read()
    if not content: raise HTTPException(400, "Empty file")
    return run_vision_pipeline(
        content,
        zone_id=_resolve_zone(zone_id) or zone_id,
        crop_hint=crop,
        greenhouse_id=greenhouse_id,
        auto_adjust_fert=auto_adjust_fert,
    )


@router.post("/vision/scan")
def scan_zones(
    zone: str = Query(default="ALL"),
    crop: str = Query(default="Greenhouse Crop"),
    greenhouse_id: Optional[int] = Query(default=None),
    auto_adjust_fert: bool = Query(default=True),
):
    targets = list(CAMERA_NODES.keys()) if zone.upper() == "ALL" else ([_resolve_zone(zone)] if _resolve_zone(zone) else [])
    if not targets: raise HTTPException(404, f"Unknown zone: {zone}")
    results, ok_count = {}, 0
    for z in targets:
        try:
            r = requests.get(CAMERA_NODES[z], timeout=4); r.raise_for_status()
            results[z] = run_vision_pipeline(r.content, zone_id=z, crop_hint=crop, greenhouse_id=greenhouse_id, auto_adjust_fert=auto_adjust_fert)
            ok_count += 1
        except Exception as exc:
            results[z] = {"zone_id": z, "status": "offline", "reason": f"කැමරාව සම්බන්ධ නැත: {exc}"}
    return {"ok": ok_count > 0, "reachable_count": ok_count, "total_zones": len(targets), "results": results}


@router.get("/vision/zones")
def get_all_zones(greenhouse_id: Optional[int] = Query(default=None)):
    out = []
    infected_count = 0
    for m in TOWER_META:
        rep = latest_zone_reports.get(m["zone_key"])
        d = rep.get("diagnosis") if rep else None
        if d:
            healthy = bool(d.get("is_healthy", True))
            if not healthy: infected_count += 1
            sev = int(d.get("severity_percent", 0))
            h = 96 if healthy else max(20, 100 - sev)
            st = "Optimal" if healthy else ("Critical" if d.get("urgency") == "CRITICAL" else "Attention")
            out.append({
                **m, "camIp": CAMERA_NODES[m["zone_key"]], "connected": True,
                "is_healthy": healthy, "health": h, "status": st,
                "crop": d.get("crop_name"), "growthStage": d.get("growth_stage"),
                "ageDays": d.get("estimated_age_days"),
                "disease_name_en": d.get("disease_name_en"),
                "disease_name_si": d.get("disease_name_si"),
                "diagnosis": d.get("disease_name_si") or d.get("disease_name_en"),
                "category": d.get("category"), "confidence": d.get("confidence_percent"),
                "severity_percent": sev, "urgency": d.get("urgency"),
                "affected_area": d.get("affected_area_location"),
                "hotspot_x": d.get("hotspot_x_pct", 50), "hotspot_y": d.get("hotspot_y_pct", 50),
                "symptoms_si": d.get("symptoms_si"), "symptoms_en": d.get("symptoms_en"),
                "action_steps_si": d.get("action_steps_si", []),
                "action_steps_en": d.get("action_steps_en", []),
                "treatment_sinhala": (d.get("action_steps_si") or [""])[0],
                "plc_action": d.get("recommended_plc_action"),
                "plc_feedback": rep.get("plc_feedback"),
                "fertilizer_adjustment": d.get("fertilizer_adjustment"),
                "engine": rep.get("engine"), "image_url": rep.get("image_url"), "timestamp": rep.get("timestamp"),
            })
        else:
            out.append({
                **m, "camIp": CAMERA_NODES[m["zone_key"]], "connected": False,
                "is_healthy": None, "health": None, "status": "Not Connected",
                "disease_name_en": "Camera Not Connected", "disease_name_si": "කැමරාව සම්බන්ධ කර නැත",
                "diagnosis": "කැමරාව සම්බන්ධ කර නැත",
                "treatment_sinhala": "පරීක්ෂා කිරීමට ඡායාරූපයක් Upload කරන්න.",
                "action_steps_si": [], "action_steps_en": [], "fertilizer_adjustment": None,
                "image_url": None, "timestamp": None,
            })

    return {
        "registered_cameras": list(CAMERA_NODES.keys()),
        "zones": out,
        "infected_count": infected_count,
        "disease_alerts": get_active_disease_alerts(),
        "active_fert_override": get_active_fert_override(greenhouse_id) if greenhouse_id else None,
    }


@router.post("/disease/apply-fertilizer")
def apply_disease_fertilizer(req: ApplyFertReq):
    zkey = _resolve_zone(req.zone_key) or req.zone_key
    rep = latest_zone_reports.get(zkey)
    if not rep or not rep.get("diagnosis"):
        raise HTTPException(404, "No diagnosis found for this zone")
    ov = save_fert_override(req.greenhouse_id, zkey, rep["diagnosis"])
    if not ov:
        return {"ok": False, "message_si": "මෙම කලාපය නිරෝගී බැවින් පොහොර වෙනසක් අවශ්‍ය නැත.", "message_en": "Zone is healthy; no fertilizer change needed."}
    return {"ok": True, "override": ov, "message_si": "ලෙඩ රෝගයට ගැළපෙන පරිදි පොහොර සැලැස්ම යාවත්කාලීන කළා!", "message_en": "Fertilizer plan adjusted for detected disease!"}


@router.delete("/disease/reset-fertilizer/{greenhouse_id}")
def reset_disease_fertilizer(greenhouse_id: int):
    init_vision_db()
    conn = sqlite3.connect(DB_PATH)
    conn.execute("UPDATE fertilizer_adjustments SET active=0 WHERE greenhouse_id=?", (greenhouse_id,))
    conn.commit(); conn.close()
    log_task("Fertilizer plan reset to standard crop schedule", "FERT_AI", "Completed", greenhouse_id)
    return {"ok": True}