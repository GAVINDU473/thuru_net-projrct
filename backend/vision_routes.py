import json
import os
import sqlite3
import time
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

import requests
from dotenv import load_dotenv
from fastapi import APIRouter, File, HTTPException, Query, Request, UploadFile, Depends, Header
from fastapi.responses import FileResponse
from pydantic import BaseModel
from pymodbus.client import ModbusTcpClient

from backend.disease_detector import analyze_plant_disease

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

CAPTURE_DIR = os.path.join("private_captures")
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
    if "greenhouse_id" not in existing_cols:
        cur.execute("ALTER TABLE vision_logs ADD COLUMN greenhouse_id INTEGER DEFAULT 0")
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


def latest_for(greenhouse_id):
    if not greenhouse_id: return {}
    init_vision_db()
    with sqlite3.connect(DB_PATH) as conn:
        rows=conn.execute("SELECT zone_id,report_json FROM vision_logs WHERE greenhouse_id=? AND id IN (SELECT max(id) FROM vision_logs WHERE greenhouse_id=? GROUP BY zone_id)",(greenhouse_id,greenhouse_id)).fetchall()
    out={}
    for zone,raw in rows:
        try: out[zone]=json.loads(raw)
        except (TypeError,ValueError): pass
    return out

def owned_vision(gh_id, authorization):
    from .main import current_user, _owned_gh
    if not gh_id: raise HTTPException(400,"Greenhouse required")
    return _owned_gh(gh_id,current_user(authorization)["username"])

def physical_vision(gh_id):
    return str(gh_id)==os.getenv("VISION_GREENHOUSE_ID", "")

# Each greenhouse owns its layout. Camera URLs stay in the server allowlist.
class ZoneConfig(BaseModel):
    zone_key: Optional[str] = None
    name: str
    kind: str = "Bed"
    row: int = 0
    col: int = 0
    camera_slot: Optional[int] = None

class LayoutConfig(BaseModel):
    zones: List[ZoneConfig]

def zone_layout(gid):
    if not gid: return []
    with sqlite3.connect(DB_PATH) as c:
        c.execute("CREATE TABLE IF NOT EXISTS greenhouse_layout(greenhouse_id INTEGER PRIMARY KEY, zones_json TEXT NOT NULL)")
        row=c.execute("SELECT zones_json FROM greenhouse_layout WHERE greenhouse_id=?",(gid,)).fetchone()
    if row: return json.loads(row[0])
    # Keep legacy reports visible only where a greenhouse already has legacy scans.
    old=latest_for(gid)
    return [{**m,"kind":"Tower","camera_slot":i+1} for i,m in enumerate(TOWER_META) if m["zone_key"] in old]

def camera_targets(gid):
    if not physical_vision(gid): return {}
    urls=list(CAMERA_NODES.values())
    return {z["zone_key"]:urls[z["camera_slot"]-1] for z in zone_layout(gid) if z.get("camera_slot")}

@router.get('/greenhouses/{gid}/layout')
def get_layout(gid:int, authorization:Optional[str]=Header(default=None)):
    owned_vision(gid,authorization)
    return {"zones":zone_layout(gid),"camera_slots":len(CAMERA_NODES),"physical_assigned":physical_vision(gid)}

@router.put('/greenhouses/{gid}/layout')
def save_layout(gid:int, req:LayoutConfig, authorization:Optional[str]=Header(default=None)):
    owned_vision(gid,authorization)
    if len(req.zones)>64: raise HTTPException(400,'Maximum 64 zones')
    old={z['zone_key'] for z in zone_layout(gid)}
    positions=set(); keys=set(); slots=set(); out=[]
    for z in req.zones:
        name=z.name.strip(); kind=z.kind.strip()
        if not name or len(name)>80 or kind not in {'Bed','Pot','Row','Tower','Other'} or not 0<=z.row<8 or not 0<=z.col<8:
            raise HTTPException(400,'Invalid zone name, type or position')
        key=z.zone_key or ('zone_'+uuid.uuid4().hex)
        if z.zone_key and key not in old: raise HTTPException(400,'Unknown zone ID')
        if key in keys or (z.row,z.col) in positions: raise HTTPException(400,'Duplicate zone or map position')
        if z.camera_slot is not None:
            if not 1<=z.camera_slot<=len(CAMERA_NODES) or z.camera_slot in slots: raise HTTPException(400,'Invalid or duplicate camera slot')
            slots.add(z.camera_slot)
        keys.add(key); positions.add((z.row,z.col))
        out.append(dict(zone_key=key,id=key,name=name,kind=kind,row=z.row,col=z.col,camera_slot=z.camera_slot,camUrl=f'CAM{z.camera_slot}' if z.camera_slot else 'Photo only',sector_si=f'{z.row+1}, {z.col+1}',sector_en=f'{z.row+1}, {z.col+1}'))
    with sqlite3.connect(DB_PATH) as c:
        c.execute('INSERT INTO greenhouse_layout(greenhouse_id,zones_json) VALUES (?,?) ON CONFLICT(greenhouse_id) DO UPDATE SET zones_json=excluded.zones_json',(gid,json.dumps(out,ensure_ascii=False)))
    return {'zones':out}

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
    if not adj.get("adjustment_needed") or diag.get("is_healthy",True):
        return None
    if not (0 <= float(adj.get("alberts_multiplier",1)) <= 1.25 and -2 <= int(adj.get("dose_delta_per_day",0)) <= 2 and -1 <= float(adj.get("ec_delta_ms",0)) <= 0.5): raise HTTPException(400,"Unverified fertilizer adjustment outside allowed advisory range")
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


def get_active_disease_alerts(greenhouse_id=None) -> List[Dict[str, Any]]:
    """Returns formatted Sinhala+English alerts for every unhealthy greenhouse zone."""
    alerts = []
    meta_by_key = {m["zone_key"]: m for m in zone_layout(greenhouse_id)}
    for zkey, rep in latest_for(greenhouse_id).items():
        if zkey not in meta_by_key: continue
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


def run_vision_pipeline(image_bytes: bytes, zone_id: str, crop_hint: str="Greenhouse Crop", plc_ip=None, greenhouse_id=None, auto_adjust_fert=False):
    if not greenhouse_id or zone_id not in {z["zone_key"] for z in zone_layout(greenhouse_id)}: raise HTTPException(400,"Invalid greenhouse or zone")
    if len(image_bytes)>8*1024*1024: raise HTTPException(413,"Image exceeds 8 MB")
    # Validate and re-encode input before private storage. No direct AI actuation.
    import cv2, numpy as np
    img=cv2.imdecode(np.frombuffer(image_bytes,np.uint8),cv2.IMREAD_COLOR)
    if img is None: raise HTTPException(400,"Invalid image")
    img=cv2.resize(img,(640,480)); ok,buf=cv2.imencode('.jpg',img)
    if not ok: raise HTTPException(400,"Image encoding failed")
    clean=buf.tobytes(); file_id=uuid.uuid4().hex
    os.makedirs(os.path.join(CAPTURE_DIR,str(greenhouse_id)),exist_ok=True)
    with open(os.path.join(CAPTURE_DIR,str(greenhouse_id),file_id+'.jpg'),'wb') as f: f.write(clean)
    analysis=analyze_plant_disease(clean,zone_id=zone_id,crop_hint=crop_hint)
    diag=analysis.get('result') if analysis.get('ok') else None
    engine=analysis.get('engine','Unavailable')
    # Heuristic fallback is not a reliable diagnosis. Keep it advisory and label as unverified.
    if diag and ('opencv' in engine.lower() or 'heuristic' in engine.lower()):
        diag=None; analysis['error']='Image screening only; reliable disease diagnosis unavailable.'
    now=time.strftime('%Y-%m-%d %H:%M:%S')
    rep={'zone_id':zone_id,'status':'analyzed' if diag else 'skipped','reason':analysis.get('error',''),'image_url':f'/api/v1/vision/images/{greenhouse_id}/{file_id}','timestamp':now,'engine':engine,'plc_feedback':'Advisory only; no hardware command sent','diagnosis':diag,'fertilizer_applied':False}
    d=diag or {}
    with sqlite3.connect(DB_PATH) as c:
        c.execute("INSERT INTO vision_logs(greenhouse_id,zone_id,crop_name,growth_stage,estimated_age_days,is_healthy,severity_percent,disease_or_deficiency,treatment_sinhala,recommended_plc_action,plc_feedback,engine,image_url,created_at,report_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",(greenhouse_id,zone_id,d.get('crop_name',crop_hint),d.get('growth_stage'),d.get('estimated_age_days',0),int(d['is_healthy']) if diag else None,d.get('severity_percent'),d.get('disease_name_en'), ' | '.join(d.get('action_steps_si',[])),d.get('recommended_plc_action'),rep['plc_feedback'],engine,rep['image_url'],now,json.dumps(rep,ensure_ascii=False)))
    log_task(f"Vision {zone_id}: {d.get('disease_name_en','Unverified / skipped')}",zone_id,'Analyzed' if diag else 'Skipped',greenhouse_id)
    return rep

@router.get('/vision/images/{greenhouse_id}/{file_id}')
def get_image(greenhouse_id:int,file_id:str,authorization:Optional[str]=Header(default=None)):
    owned_vision(greenhouse_id,authorization)
    if len(file_id)!=32 or any(x not in '0123456789abcdef' for x in file_id): raise HTTPException(404,'Image not found')
    path=os.path.join(CAPTURE_DIR,str(greenhouse_id),file_id+'.jpg')
    if not os.path.isfile(path): raise HTTPException(404,'Image not found')
    return FileResponse(path,media_type='image/jpeg',headers={'Cache-Control':'private, no-store'})

def _resolve_zone(zone: str, gid: int) -> Optional[str]:
    for m in zone_layout(gid):
        if zone == m["zone_key"]: return zone
        if zone.upper() in (m["id"].upper(), m["camUrl"].upper()): return m["zone_key"]
    return None


class ApplyFertReq(BaseModel):
    greenhouse_id: int
    zone_key: str


@router.post("/vision/upload")
async def upload_cam(request: Request, zone_id: str = "CAM1_T1_T3_Outer", greenhouse_id: Optional[int] = None, authorization:Optional[str]=Header(default=None)):
    gh=owned_vision(greenhouse_id,authorization)
    body = await request.body()
    if not body: raise HTTPException(400, "Empty JPEG")
    return run_vision_pipeline(body, zone_id=zone_id, greenhouse_id=greenhouse_id,crop_hint=gh["crop"])


@router.post("/vision/upload-file/{zone_id}")
async def upload_photo(
    zone_id: str,
    crop: str = "Greenhouse Crop",
    greenhouse_id: Optional[int] = None,
    auto_adjust_fert: bool = False,
    file: UploadFile = File(...),
    authorization:Optional[str]=Header(default=None),
):
    gh=owned_vision(greenhouse_id,authorization)
    content = await file.read(8*1024*1024+1)
    if not content: raise HTTPException(400, "Empty file")
    return run_vision_pipeline(
        content,
        zone_id=_resolve_zone(zone_id, greenhouse_id) or zone_id,
        crop_hint=gh["crop"],
        greenhouse_id=greenhouse_id,
        auto_adjust_fert=auto_adjust_fert,
    )


@router.post("/vision/scan")
def scan_zones(
    zone: str = Query(default="ALL"),
    crop: str = Query(default="Greenhouse Crop"),
    greenhouse_id: Optional[int] = Query(default=None),
    auto_adjust_fert: bool = Query(default=False),
    authorization:Optional[str]=Header(default=None),
):
    gh=owned_vision(greenhouse_id,authorization)
    if not physical_vision(greenhouse_id): raise HTTPException(409,"Physical cameras not assigned to this greenhouse")
    assigned = camera_targets(greenhouse_id)
    targets = list(assigned) if zone.upper() == "ALL" else [z for z in assigned if z == _resolve_zone(zone, greenhouse_id)]
    if not targets: raise HTTPException(404, f"Unknown zone: {zone}")
    results, ok_count = {}, 0
    for z in targets:
        try:
            r = requests.get(assigned[z], timeout=4); r.raise_for_status()
            results[z] = run_vision_pipeline(r.content, zone_id=z, crop_hint=gh["crop"], greenhouse_id=greenhouse_id, auto_adjust_fert=auto_adjust_fert)
            ok_count += 1
        except Exception as exc:
            results[z] = {"zone_id": z, "status": "offline", "reason": f"කැමරාව සම්බන්ධ නැත: {exc}"}
    return {"ok": ok_count > 0, "reachable_count": ok_count, "total_zones": len(targets), "results": results}


@router.get("/vision/zones")
def get_all_zones(greenhouse_id: Optional[int] = Query(default=None),authorization:Optional[str]=Header(default=None)):
    owned_vision(greenhouse_id,authorization)
    latest=latest_for(greenhouse_id)
    assigned=camera_targets(greenhouse_id)
    out = []
    infected_count = 0
    for m in zone_layout(greenhouse_id):
        rep = latest.get(m["zone_key"])
        d = rep.get("diagnosis") if rep else None
        if d:
            healthy = bool(d.get("is_healthy", True))
            if not healthy: infected_count += 1
            sev = int(d.get("severity_percent", 0))
            h = 96 if healthy else max(20, 100 - sev)
            st = "Optimal" if healthy else ("Critical" if d.get("urgency") == "CRITICAL" else "Attention")
            out.append({
                **m, "camIp": assigned.get(m["zone_key"], "Not assigned"), "connected": True, "camera_status": "Last analyzed image (not live connectivity)",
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
                **m, "camIp": assigned.get(m["zone_key"], "Not assigned"), "connected": False,
                "is_healthy": None, "health": None, "status": "Not Connected",
                "disease_name_en": "Camera Not Connected", "disease_name_si": "කැමරාව සම්බන්ධ කර නැත",
                "diagnosis": "කැමරාව සම්බන්ධ කර නැත",
                "treatment_sinhala": "පරීක්ෂා කිරීමට ඡායාරූපයක් Upload කරන්න.",
                "action_steps_si": [], "action_steps_en": [], "fertilizer_adjustment": None,
                "image_url": rep.get("image_url") if rep else None, "timestamp": rep.get("timestamp") if rep else None,
            })

    return {
        "registered_cameras": list(assigned),
        "zones": out,
        "infected_count": infected_count,
        "disease_alerts": get_active_disease_alerts(greenhouse_id),
        "active_fert_override": get_active_fert_override(greenhouse_id) if greenhouse_id else None,
    }


@router.post("/disease/apply-fertilizer")
def apply_disease_fertilizer(req: ApplyFertReq,authorization:Optional[str]=Header(default=None)):
    owned_vision(req.greenhouse_id,authorization)
    zkey = _resolve_zone(req.zone_key, req.greenhouse_id) or req.zone_key
    if zkey not in {z["zone_key"] for z in zone_layout(req.greenhouse_id)}: raise HTTPException(404,"Unknown zone")
    rep = latest_for(req.greenhouse_id).get(zkey)
    if not rep or not rep.get("diagnosis"):
        raise HTTPException(404, "No diagnosis found for this zone")
    ov = save_fert_override(req.greenhouse_id, zkey, rep["diagnosis"])
    if not ov:
        return {"ok": False, "message_si": "මෙම කලාපය නිරෝගී බැවින් පොහොර වෙනසක් අවශ්‍ය නැත.", "message_en": "Zone is healthy; no fertilizer change needed."}
    return {"ok": True, "override": ov, "message_si": "ලෙඩ රෝගයට ගැළපෙන පරිදි පොහොර සැලැස්ම යාවත්කාලීන කළා!", "message_en": "Fertilizer plan adjusted for detected disease!"}


@router.delete("/disease/reset-fertilizer/{greenhouse_id}")
def reset_disease_fertilizer(greenhouse_id: int,authorization:Optional[str]=Header(default=None)):
    owned_vision(greenhouse_id,authorization)
    init_vision_db()
    conn = sqlite3.connect(DB_PATH)
    conn.execute("UPDATE fertilizer_adjustments SET active=0 WHERE greenhouse_id=?", (greenhouse_id,))
    conn.commit(); conn.close()
    log_task("Fertilizer plan reset to standard crop schedule", "FERT_AI", "Completed", greenhouse_id)
    return {"ok": True}