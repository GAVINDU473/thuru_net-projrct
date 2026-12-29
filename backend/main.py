import asyncio, base64, hashlib, hmac, json, os, secrets, sqlite3, time
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta
import re, math
from typing import Any, Dict, List, Optional, Union
import joblib, pandas as pd
from dotenv import load_dotenv

load_dotenv()

from fastapi import Request, Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from pymodbus.client import ModbusTcpClient
from backend.network_controller import NetworkController
from backend.vision_routes import (
    get_active_disease_alerts,
    get_active_fert_override,
    init_vision_db,
    log_task,
    router as vision_router,
)
from backend.vision_scheduler import scheduler_router, vision_background_loop

PLC_PORT = int(os.getenv("PLC_PORT", "502"))
DB_PATH = "agrivoice_production.db" if (not os.path.exists("thurunet_production.db") and os.path.exists("agrivoice_production.db")) else "thurunet_production.db"
MODEL_PATH = "agrivoice_ai_model.pkl" if (not os.path.exists("thurunet_ai_model.pkl") and os.path.exists("agrivoice_ai_model.pkl")) else "thurunet_ai_model.pkl"
APP_SECRET = os.getenv("APP_SECRET_KEY") or secrets.token_hex(32)
LIVE_HARDWARE = os.getenv("LIVE_HARDWARE", "false").lower() == "true"
ALLOWED_PLC_IP = os.getenv("PLC_IP", "192.168.1.150")
NETWORK = NetworkController(ModbusTcpClient, ALLOWED_PLC_IP, PLC_PORT,
    backup=os.getenv("PLC_BACKUP_IP", ""), identity=int(os.getenv("PLC_DEVICE_ID", "0") or "0"), db_path=DB_PATH)
NETWORK.greenhouse_id = os.getenv("LIVE_GREENHOUSE_ID", "")
ENABLED_CHANNELS = {0} if os.getenv("ENABLE_FAN", "false").lower()=="true" else set()
ENABLE_SERVO = os.getenv("ENABLE_SERVO", "false").lower() == "true"
CORS_ORIGINS = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000").split(",")
    if o.strip()
]

RELAY_MAP = {"Y0_FAN": 0, "FAN": 0, "Y1_PUMP": 1, "Y1_WATER": 1, "PUMP": 1, "Y2_FERT": 2, "Y3_AUX": 3, "Y3_LIGHT": 3}
CH_NAME = {0: "Y0_FAN", 1: "Y1_PUMP", 2: "Y2_FERT", 3: "Y3_AUX"}

WORLD_CROPS: Dict[str, Dict[str, Any]] = {
    "Strawberry":     {"cat": "Fruit",     "best": "Japan",               "tmin": 16.0, "tmax": 22.0, "lmin": 20000, "lmax": 42000, "wmin": 55, "wmax": 85, "ph": 5.8, "ec": 1.4, "npk": "15-10-30", "gw": 3.5, "doses": 3, "cycle": 90,  "ypp": 0.65, "yunit": "kg"},
    "Bell Pepper":    {"cat": "Vegetable", "best": "Netherlands",         "tmin": 20.0, "tmax": 26.5, "lmin": 30000, "lmax": 55000, "wmin": 50, "wmax": 85, "ph": 6.0, "ec": 2.2, "npk": "18-18-18", "gw": 6.0, "doses": 4, "cycle": 95,  "ypp": 2.80, "yunit": "kg"},
    "Salad Cucumber": {"cat": "Vegetable", "best": "Netherlands",         "tmin": 21.0, "tmax": 27.5, "lmin": 25000, "lmax": 45000, "wmin": 60, "wmax": 90, "ph": 5.9, "ec": 2.0, "npk": "19-19-19", "gw": 5.5, "doses": 4, "cycle": 65,  "ypp": 4.20, "yunit": "kg"},
    "Cherry Tomato":  {"cat": "Vegetable", "best": "Netherlands",         "tmin": 19.0, "tmax": 25.5, "lmin": 30000, "lmax": 52000, "wmin": 50, "wmax": 85, "ph": 6.0, "ec": 2.5, "npk": "15-10-30", "gw": 6.5, "doses": 4, "cycle": 85,  "ypp": 3.20, "yunit": "kg"},
    "Lettuce":        {"cat": "Leafy",     "best": "Netherlands",         "tmin": 16.0, "tmax": 22.0, "lmin": 14000, "lmax": 26000, "wmin": 60, "wmax": 88, "ph": 6.0, "ec": 1.2, "npk": "20-10-20", "gw": 2.5, "doses": 2, "cycle": 45,  "ypp": 0.35, "yunit": "kg"},
    "Beans":          {"cat": "Vegetable", "best": "Sri Lanka / Kenya",   "tmin": 18.0, "tmax": 26.0, "lmin": 22000, "lmax": 42000, "wmin": 55, "wmax": 82, "ph": 6.2, "ec": 1.5, "npk": "15-15-20", "gw": 3.2, "doses": 3, "cycle": 60,  "ypp": 0.55, "yunit": "kg"},
    "Scotch Bonnet":  {"cat": "Spice",     "best": "Sri Lanka / Jamaica", "tmin": 22.0, "tmax": 30.0, "lmin": 28000, "lmax": 50000, "wmin": 50, "wmax": 80, "ph": 6.2, "ec": 2.0, "npk": "15-15-25", "gw": 5.0, "doses": 3, "cycle": 90,  "ypp": 1.40, "yunit": "kg"},
    "Vanilla":        {"cat": "Spice",     "best": "Madagascar",          "tmin": 24.0, "tmax": 29.0, "lmin": 12000, "lmax": 22000, "wmin": 60, "wmax": 85, "ph": 6.2, "ec": 1.3, "npk": "19-19-19", "gw": 2.8, "doses": 2, "cycle": 180, "ypp": 0.90, "yunit": "kg"},
    "Saffron":        {"cat": "Spice",     "best": "Iran",                "tmin": 14.0, "tmax": 20.0, "lmin": 20000, "lmax": 35000, "wmin": 35, "wmax": 65, "ph": 6.5, "ec": 1.1, "npk": "10-20-20", "gw": 1.8, "doses": 2, "cycle": 120, "ypp": 0.08, "yunit": "kg"},
    "Rose":           {"cat": "Flower",    "best": "Netherlands / Kenya", "tmin": 18.0, "tmax": 24.5, "lmin": 28000, "lmax": 48000, "wmin": 55, "wmax": 80, "ph": 5.8, "ec": 1.8, "npk": "16-12-24", "gw": 4.2, "doses": 3, "cycle": 60,  "ypp": 14.0, "yunit": "stems"},
    "Orchid":         {"cat": "Flower",    "best": "Thailand",            "tmin": 22.0, "tmax": 27.5, "lmin": 12000, "lmax": 25000, "wmin": 50, "wmax": 75, "ph": 5.7, "ec": 0.9, "npk": "20-20-20", "gw": 1.5, "doses": 2, "cycle": 120, "ypp": 4.0,  "yunit": "spikes"},
    "Anthurium":      {"cat": "Flower",    "best": "Netherlands",         "tmin": 20.0, "tmax": 27.0, "lmin": 12000, "lmax": 22000, "wmin": 55, "wmax": 80, "ph": 5.6, "ec": 1.1, "npk": "15-15-30", "gw": 2.0, "doses": 2, "cycle": 90,  "ypp": 6.0,  "yunit": "flowers"},
    "Gerbera":        {"cat": "Flower",    "best": "Netherlands",         "tmin": 18.0, "tmax": 25.0, "lmin": 25000, "lmax": 45000, "wmin": 50, "wmax": 80, "ph": 5.8, "ec": 1.6, "npk": "15-10-25", "gw": 3.4, "doses": 3, "cycle": 75,  "ypp": 12.0, "yunit": "stems"},
    "Tulip":          {"cat": "Flower",    "best": "Netherlands",         "tmin": 13.0, "tmax": 18.5, "lmin": 15000, "lmax": 30000, "wmin": 50, "wmax": 75, "ph": 6.3, "ec": 1.2, "npk": "14-14-28", "gw": 2.2, "doses": 2, "cycle": 60,  "ypp": 1.0,  "yunit": "stems"},
    "Chrysanthemum":  {"cat": "Flower",    "best": "Netherlands",         "tmin": 18.0, "tmax": 24.0, "lmin": 22000, "lmax": 38000, "wmin": 50, "wmax": 80, "ph": 5.9, "ec": 1.7, "npk": "15-15-25", "gw": 3.2, "doses": 3, "cycle": 80,  "ypp": 8.0,  "yunit": "stems"},
    "Blueberry":      {"cat": "Fruit",     "best": "Peru / USA",          "tmin": 18.0, "tmax": 25.0, "lmin": 28000, "lmax": 50000, "wmin": 55, "wmax": 80, "ph": 4.8, "ec": 1.2, "npk": "20-10-20", "gw": 4.0, "doses": 3, "cycle": 110, "ypp": 1.80, "yunit": "kg"},
    "Melon":          {"cat": "Fruit",     "best": "Japan",               "tmin": 22.0, "tmax": 29.0, "lmin": 32000, "lmax": 55000, "wmin": 50, "wmax": 80, "ph": 6.0, "ec": 2.2, "npk": "15-10-30", "gw": 6.2, "doses": 4, "cycle": 85,  "ypp": 2.40, "yunit": "kg"},
}

CROP_ALIASES = {"beens": "Beans", "bean": "Beans", "tomato": "Cherry Tomato", "cucumber": "Salad Cucumber", "chilli": "Scotch Bonnet"}
manual_override_until: Dict[int, float] = {}


def _db():
    c = sqlite3.connect(DB_PATH)
    c.row_factory = sqlite3.Row
    return c


def _ensure_col(cur, tbl: str, col: str, col_def: str):
    if col not in {r[1] for r in cur.execute(f"PRAGMA table_info({tbl})").fetchall()}:
        cur.execute(f"ALTER TABLE {tbl} ADD COLUMN {col} {col_def}")


def init_db():
    init_vision_db()
    c = _db(); cur = c.cursor()
    cur.execute("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, full_name TEXT NOT NULL, password_hash TEXT NOT NULL)")
    cur.execute("""CREATE TABLE IF NOT EXISTS greenhouses (
        id INTEGER PRIMARY KEY AUTOINCREMENT, owner_username TEXT NOT NULL, name TEXT NOT NULL,
        location TEXT NOT NULL, plc_ip TEXT NOT NULL, slave_id TEXT NOT NULL DEFAULT '0x01',
        crop TEXT NOT NULL, country TEXT NOT NULL DEFAULT 'Sri Lanka', growth_day INTEGER NOT NULL DEFAULT 1,
        daily_summary TEXT, plant_count INTEGER NOT NULL DEFAULT 100,
        fertilizer_applied INTEGER NOT NULL DEFAULT 0, last_fertilized_date TEXT,
        planted_date TEXT, auto_pilot INTEGER NOT NULL DEFAULT 1)""")
    cur.execute("""CREATE TABLE IF NOT EXISTS rules (
        id INTEGER PRIMARY KEY AUTOINCREMENT, greenhouse_id INTEGER NOT NULL, source TEXT NOT NULL,
        sensor TEXT NOT NULL, operator TEXT NOT NULL, threshold REAL NOT NULL, unit TEXT NOT NULL,
        device TEXT NOT NULL, action TEXT NOT NULL, qos TEXT NOT NULL DEFAULT 'NORMAL')""")
    cur.execute("""CREATE TABLE IF NOT EXISTS telemetry_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT, greenhouse_id INTEGER DEFAULT 1, timestamp TEXT NOT NULL,
        temperature REAL, light_lux REAL, water_level REAL,
        relay_y0 INTEGER, relay_y1 INTEGER, relay_y2 INTEGER, relay_y3 INTEGER, hw_mask INTEGER DEFAULT 0)""")
    _ensure_col(cur, "telemetry_logs", "greenhouse_id", "INTEGER DEFAULT 1")
    _ensure_col(cur, "telemetry_logs", "hw_mask", "INTEGER DEFAULT 0")
    _ensure_col(cur, "telemetry_logs", "light_state", "TEXT")
    _ensure_col(cur, "task_history", "greenhouse_id", "INTEGER DEFAULT 0")
    _ensure_col(cur, "greenhouses", "plant_count", "INTEGER NOT NULL DEFAULT 100")
    _ensure_col(cur, "greenhouses", "planted_date", "TEXT")
    _ensure_col(cur, "greenhouses", "auto_pilot", "INTEGER NOT NULL DEFAULT 1")
    c.commit(); c.close()


crop_ml_model = None
if os.getenv('ENABLE_ML_MODEL','false').lower()=='true' and os.path.exists(MODEL_PATH):
    try: crop_ml_model=joblib.load(MODEL_PATH) # only locally trusted model files
    except Exception as exc: print('Model unavailable:',type(exc).__name__)


def calc_growth_day(planted_date_str: Optional[str], fallback_day: int = 1) -> int:
    if planted_date_str:
        try:
            return max(1, (date.today() - date.fromisoformat(planted_date_str.strip()[:10])).days + 1)
        except ValueError:
            pass
    return max(1, int(fallback_day or 1))


# --- AUTH ---
def hash_pw(pw: str) -> str:
    salt = secrets.token_hex(16)
    return f"pbkdf2${salt}${hashlib.pbkdf2_hmac('sha256', pw.encode(), salt.encode(), 120_000).hex()}"

def verify_pw(pw: str, stored: str) -> bool:
    if stored.startswith("pbkdf2$"):
        try:
            _, s, h = stored.split("$", 2)
            return hmac.compare_digest(hashlib.pbkdf2_hmac("sha256", pw.encode(), s.encode(), 120_000).hex(), h)
        except ValueError:
            return False
    return hmac.compare_digest(hashlib.sha256(pw.encode()).hexdigest(), stored)

def make_token(username: str, full_name: str) -> str:
    raw = base64.urlsafe_b64encode(json.dumps({"sub": username, "name": full_name, "exp": int(time.time()) + 604800}).encode()).decode()
    return f"{raw}.{hmac.new(APP_SECRET.encode(), raw.encode(), hashlib.sha256).hexdigest()}"

def current_user(authorization: Optional[str] = Header(default=None)) -> Dict[str, str]:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Login required / පිවිසීම අවශ්‍යයි")
    try:
        raw, sig = authorization.split(" ", 1)[1].strip().split(".", 1)
        if not hmac.compare_digest(sig, hmac.new(APP_SECRET.encode(), raw.encode(), hashlib.sha256).hexdigest()):
            raise ValueError()
        p = json.loads(base64.urlsafe_b64decode(raw).decode())
        if p.get("exp", 0) < int(time.time()): raise ValueError()
        return {"username": p["sub"], "full_name": p.get("name", p["sub"])}
    except Exception:
        raise HTTPException(401, "Session expired / Session එක කල් ඉකුත් වී ඇත")


# --- SCHEMAS ---
class RegisterReq(BaseModel):
    username: str = Field(min_length=3); full_name: str = Field(min_length=2); password: str = Field(min_length=8)

class LoginReq(BaseModel):
    username: str; password: str

class GhCreate(BaseModel):
    name: str; location: str = "Kandy, Sri Lanka"; plc_ip: str = "192.168.1.150"
    slave_id: str = "0x01"; crop: str = "Strawberry"; planted_date: Optional[str] = None
    growth_day: Optional[int] = None; plant_count: int = 100; auto_pilot: bool = False

class AutoPilotReq(BaseModel):
    enabled: bool

class RuleReq(BaseModel):
    source: str = "ThuruNet Block Studio"; sensor: str; operator: str; threshold: float
    unit: str = ""; device: str; action: str; qos: str = "NORMAL"

class ValidateReq(BaseModel):
    crop: str; growth_day: int = 20; sensor: str; operator: str; threshold: float
    device: str; action: str; ambient_temp: Optional[float] = None

class RelayReq(BaseModel):
    channel: Union[int, str]; state: bool

class ServoReq(BaseModel):
    angle: int

class VoiceReq(BaseModel):
    transcript: str


# --- AGRONOMIC ENGINE (WITH AUTOMATIC DISEASE-BASED FERTILIZER ADJUSTMENT) ---
def _resolve_crop_key(crop: str) -> Optional[str]:
    clean = crop.strip().lower()
    if clean in CROP_ALIASES: return CROP_ALIASES[clean]
    return next((k for k in WORLD_CROPS if k.lower() == clean), None)


def get_crop_plan(
    crop: str, day: int, plants: int = 100,
    live_t: Optional[float] = None, live_w: Optional[float] = None,
    greenhouse_id: Optional[int] = None,
):
    key = _resolve_crop_key(crop)
    p = WORLD_CROPS.get(key, {
        "cat": "Custom", "best": "Unverified custom profile", "tmin": 18.0, "tmax": 25.0,
        "lmin": 18000, "lmax": 38000, "wmin": 50, "wmax": 85, "ph": 6.0, "ec": 1.6,
        "npk": "19-19-19", "gw": 3.5, "doses": 3, "cycle": 75, "ypp": 1.2, "yunit": "kg",
    })
    tmax, fan_t, shade_l, eng = float(p["tmax"]), round(float(p["tmax"]) + 0.5, 1), int(p["lmax"]), "ThuruNet Agronomic KB"

    if crop_ml_model is not None and key in {"Vanilla", "Strawberry", "Saffron", "Bell Pepper", "Orchid"}:
        try:
            preds = crop_ml_model.predict(pd.DataFrame([{"Crop": key, "Country": p["best"].split("/")[0].strip(), "Growth_Day": day, "Ambient_Temp": live_t if live_t is not None else 28.5}]))[0]
            tmax, fan_t, shade_l = round(float(preds[0]), 1), round(float(preds[2]), 1), int(round(float(preds[3])))
            eng = "ThuruNet AI Model (RandomForest)"
        except Exception:
            pass

    # Share the stage model between today's calculation and the planning view.
    stages = [("Seedling", .16, .55, .70), ("Vegetative", .50, 1., 1.),
              ("Flowering / Fruiting", .83, 1.25, 1.15), ("Harvest / Flush", 1., .65, .75)]
    stage, _, mult, ec_m = next((x for x in stages if day <= p["cycle"] * x[1]), stages[-1])
    reference = [{
        "end": int(p["cycle"] * fraction),
        "water_l": round(plants * .45 * factor, 1),
        "feed_g": round((p["gw"] / 7.) * plants * factor, 1),
        "ec": round(p["ec"] * ec_factor, 2),
    } for _, fraction, factor, ec_factor in stages] if key else []
    doses = p["doses"]
    note_si = "සෙන්සර් සම්බන්ධ නැති නිසා සම්මත පොහොර වාර ගණන ගණනය කර ඇත."
    note_en = "Using baseline dosing schedule (live sensors not connected)."
    if live_t is not None or live_w is not None:
        note_si = "සජීවී සෙන්සර් දත්ත අනුව පොහොර වාර ගණන ස්වයංක්‍රීයව සකස් කර ඇත."
        note_en = "Dosing frequency tuned from live PLC sensors."
        if live_t is not None and live_t > fan_t + 1.5: doses += 1
        if live_w is not None and live_w < 35: doses = max(1, doses - 1)

    base_daily_g = round((p["gw"] / 7.0) * plants * mult, 1)
    daily_g = base_daily_g
    target_ec = round(p["ec"] * ec_m, 2)
    npk_ratio = p["npk"]
    disease_adjusted = False
    fert_override = get_active_fert_override(greenhouse_id) if greenhouse_id else None

    if fert_override:
        disease_adjusted = True
        daily_g = round(max(0.0, base_daily_g * float(fert_override["alberts_multiplier"])), 1)
        doses = max(1, min(5, doses + int(fert_override["dose_delta"])))
        target_ec = round(max(0.4, target_ec + float(fert_override["ec_delta"])), 2)
        if fert_override.get("npk_override"):
            npk_ratio = fert_override["npk_override"]
        note_si = f"රෝග පාලන Adjust ({fert_override['disease_si']}): {fert_override['supplement_si']}"
        note_en = f"Disease Adjusted ({fert_override['disease_en']}): {fert_override['supplement_en']}"

    dose_hours = {1: [8], 2: [8, 16], 3: [7, 12, 17], 4: [7, 11, 15, 18], 5: [7, 10, 13, 16, 18]}.get(min(5, max(1, doses)), [7, 12, 17])
    daily_l = round(plants * 0.45 * mult * (1.15 if (live_t and live_t > 29) else 1.0), 1)
    return {
        "stage_reference": reference, "profile_verified": key is not None, "profile_note": "Built-in reference estimates; validate locally before enabling automatic control" if key else "Unverified custom crop: generic reference only; automation disabled",
        "crop": key or crop, "category": p["cat"], "emulated_country": p["best"],
        "growth_stage": stage, "growth_day": day, "cycle_days": p["cycle"],
        "yield_per_plant": p["ypp"], "yield_unit": p["yunit"], "engine": eng,
        "climate": {"temp_min_c": p["tmin"], "temp_max_c": tmax, "fan_trigger_c": fan_t, "lux_min": p["lmin"], "shade_trigger_lux": shade_l, "water_min_pct": p["wmin"], "water_max_pct": p["wmax"]},
        "fertigation": {
            "npk_ratio": npk_ratio, "target_ph": p["ph"], "target_ec_ms": target_ec,
            "plant_count": plants, "base_alberts_grams": base_daily_g, "daily_alberts_grams": daily_g,
            "daily_water_liters": daily_l, "doses_per_day": doses, "dose_hours": dose_hours,
            "grams_per_dose": round(daily_g / max(1, doses), 1),
            "liters_per_dose": round(daily_l / max(1, doses), 1),
            "disease_adjusted": disease_adjusted, "disease_override": fert_override,
            "condition_note_si": note_si, "condition_note_en": note_en,
        },
    }


def validate_rule(req: ValidateReq) -> Dict[str, Any]:
    plan = get_crop_plan(req.crop, req.growth_day, live_t=req.ambient_temp)
    cl = plan["climate"]
    s, op, v, dev, act = req.sensor.lower(), req.operator.strip(), float(req.threshold), req.device.upper(), req.action.upper()
    verdict, score, sug = "CORRECT", 96, None
    msg_si = f"නිවැරදි තීරණයකි! {plan['crop']} (දින {req.growth_day} — {plan['emulated_country']}) සඳහා සුදුසුයි."
    msg_en = f"Valid decision! Matches {plan['crop']} ({plan['emulated_country']})."

    if "temp" in s:
        tmin, tmax, ft = cl["temp_min_c"], cl["temp_max_c"], cl["fan_trigger_c"]
        if "FAN" in dev:
            if (op == ">" and act == "OFF") or (op == "<" and act == "ON"):
                verdict, score = "INCORRECT", 15
                msg_si, msg_en = f"වැරදි තීරණයකි! උෂ්ණත්වය > {ft}°C විට Fan ON විය යුතුය.", f"Reversed logic! Fan must turn ON when Temp > {ft}°C."
                sug = {"sensor": "Temperature", "operator": ">", "threshold": ft, "unit": "°C", "device": "Y0_FAN", "action": "ON"}
            elif op == ">" and act == "ON" and v > ft + 4.0:
                verdict, score = "INCORRECT", 25
                msg_si, msg_en = f"වැරදි අගයකි! {plan['crop']} උපරිමය {tmax}°C (Fan: {ft}°C).", f"Unsafe! {plan['crop']} Fan Trigger is {ft}°C."
                sug = {"sensor": "Temperature", "operator": ">", "threshold": ft, "unit": "°C", "device": "Y0_FAN", "action": "ON"}
            elif op == ">" and act == "ON" and (v < tmin or abs(v - ft) > 2.0):
                verdict, score = "WARNING", 72
                msg_si, msg_en = f"අවවාදයයි! ප්‍රශස්ත Fan Trigger අගය {ft}°C වේ.", f"Recommended Fan Trigger: {ft}°C."
                sug = {"sensor": "Temperature", "operator": ">", "threshold": ft, "unit": "°C", "device": "Y0_FAN", "action": "ON"}
        elif "SERVO" in dev and op == ">" and ("0" in act or "OPEN" in act):
            verdict, score = "INCORRECT", 20
            msg_si, msg_en = "වැරදි තීරණයකි! අධික තාපයේදී Shade Net 90° වැසිය යුතුය.", "High temp requires closing Shade Net (90°)."
            sug = {"sensor": "Temperature", "operator": ">", "threshold": ft, "unit": "°C", "device": "SERVO", "action": "90"}
    elif "water" in s or "soil" in s:
        wmin, wmax = cl["water_min_pct"], cl["water_max_pct"]
        if "PUMP" in dev:
            if (op == "<" and act == "OFF") or (op == ">" and act == "ON"):
                verdict, score = "INCORRECT", 10
                msg_si, msg_en = f"වැරදි තීරණයකි! තෙතමනය < {wmin}% විට Water Pump ON විය යුතුය.", f"Pump must turn ON when Water < {wmin}%."
                sug = {"sensor": "Water Level", "operator": "<", "threshold": wmin, "unit": "%", "device": "Y1_PUMP", "action": "ON"}
            elif op == "<" and act == "ON" and (v < 25 or v > wmax):
                verdict, score = ("INCORRECT", 30) if v < 25 else ("WARNING", 58)
                msg_si, msg_en = f"නිර්දේශිත ජල සීමාව < {wmin}% වේ.", f"Recommended moisture trigger: < {wmin}%."
                sug = {"sensor": "Water Level", "operator": "<", "threshold": wmin, "unit": "%", "device": "Y1_PUMP", "action": "ON"}
    elif "light" in s or "lux" in s:
        lmin, lmax = cl["lux_min"], cl["shade_trigger_lux"]
        if "SERVO" in dev and op == ">" and ("0" in act or "OPEN" in act):
            verdict, score = "INCORRECT", 15
            msg_si, msg_en = "වැරදි තීරණයකි! අධික එළියේදී Shade Net 90° වැසිය යුතුය.", "Close Shade Net (90°) at high sunlight."
            sug = {"sensor": "Light", "operator": ">", "threshold": lmax, "unit": "Lux", "device": "SERVO", "action": "90"}
        elif "SERVO" in dev and op == ">" and (v > lmax * 1.35 or v < lmin * 0.7):
            verdict, score = ("INCORRECT", 30) if v > lmax * 1.35 else ("WARNING", 58)
            msg_si, msg_en = f"ප්‍රශස්ත Shade සීමාව {lmax} Lux වේ.", f"Recommended shade trigger: {lmax} Lux."
            sug = {"sensor": "Light", "operator": ">", "threshold": lmax, "unit": "Lux", "device": "SERVO", "action": "90"}

    return {
        "verdict": verdict, "score": score, "engine": plan["engine"], "crop": plan["crop"],
        "emulated_country": plan["emulated_country"], "message_si": msg_si, "message_en": msg_en,
        "optimal_info_si": f"උෂ්ණත්වය: {cl['temp_min_c']}–{cl['temp_max_c']}°C | ජලය: {cl['water_min_pct']}–{cl['water_max_pct']}% | Shade>{cl['shade_trigger_lux']} Lux",
        "optimal_info_en": f"Temp: {cl['temp_min_c']}–{cl['temp_max_c']}°C | Water: {cl['water_min_pct']}–{cl['water_max_pct']}% | Shade>{cl['shade_trigger_lux']} Lux",
        "suggested_rule": sug,
    }


def compute_yield_forecast(gh: Dict[str, Any], plan: Dict[str, Any], enriched_rules: List[Dict[str, Any]], state: Dict[str, Any]) -> Dict[str, Any]:
    plants = int(gh.get("plant_count", 100))
    day = calc_growth_day(gh.get("planted_date"), gh.get("growth_day", 1))
    cycle = int(plan["cycle_days"])
    optimal_total = round(plants * float(plan["yield_per_plant"]), 1)
    avg_rule = (sum(r["validation"]["score"] for r in enriched_rules) / len(enriched_rules)) if enriched_rules else 94.0
    eff = max(0.45, min(1.0, avg_rule / 100.0))

    d_alerts = get_active_disease_alerts(gh["id"])
    if d_alerts:
        eff *= max(0.65, 1.0 - (len(d_alerts) * 0.06))

    projected_total = round(optimal_total * eff, 1)
    steps = [0, int(cycle * 0.17), int(cycle * 0.33), int(cycle * 0.50), int(cycle * 0.67), int(cycle * 0.83), cycle]
    curve = []
    for d in steps:
        f = d / max(1, cycle)
        sf = (f ** 1.45) / ((f ** 1.45) + ((1 - f) ** 1.45) + 1e-6) if d < cycle else 1.0
        curve.append({"day": f"D{d}", "optimal_yield": round(optimal_total * sf, 1), "projected_yield": round(projected_total * sf, 1)})
    return {
        "optimal_total_yield": optimal_total, "projected_total_yield": projected_total, "yield_unit": plan["yield_unit"],
        "efficiency_pct": round(eff * 100), "days_to_harvest": max(0, cycle - day), "cycle_days": cycle,
        "rule_score_avg": round(avg_rule),
        "basis_si": f"රෝග කලාප {len(d_alerts)} හඳුනාගත් නිසා පොහොර Adjust කර අස්වැන්න ආරක්ෂා කෙරේ" if d_alerts else "AI Auto-Pilot සහ Active Rules මත ඇස්තමේන්තුව",
        "basis_en": f"{len(d_alerts)} disease zone(s) factored — fertilizer adjusted to protect yield" if d_alerts else "Projected under AI Auto-Pilot & Active Rules",
        "curve": curve,
    }


# --- MODBUS TCP HARDWARE ---
def _i16(v: int) -> int: return v - 65536 if v >= 32768 else v
def _mask(m: int) -> Dict[str, bool]: return {"temp_sensor": bool(m & 1), "ldr_sensor": bool(m & 2), "water_sensor": bool(m & 4), "aux_switch": bool(m & 8), "relays_ready": bool(m & 16)}

def _write_coil(ip: str, ch: int, state: bool) -> bool:
    if ch not in ENABLED_CHANNELS and state: return False
    if not LIVE_HARDWARE or ip != ALLOWED_PLC_IP: return False
    return NETWORK.submit('coil', ch, state) is True

def _write_servo(ip: str, ang: int) -> bool:
    if not ENABLE_SERVO or not LIVE_HARDWARE or ip != ALLOWED_PLC_IP: return False
    return NETWORK.submit('servo', 0, max(0, min(90, int(ang)))) is True

def read_plc(ip: str) -> Dict[str, Any]:
    result = NETWORK.submit('telemetry') if LIVE_HARDWARE and ip == ALLOWED_PLC_IP else None
    if result is None:
        return {"online": False, "plc_ip": ip, "temperature": None, "light_lux": None, "water_level": None, "relays": {k: None for k in CH_NAME.values()}, "servo_angle": None, "hw_mask": 0, "sensors_connected": _mask(0)}
    regs, coils, hregs = result
    hm = regs.registers[3] if (not regs.isError() and len(regs.registers) >= 4) else 0
    ok = _mask(hm)
    rt = _i16(regs.registers[0]) if not regs.isError() else -999
    rl = regs.registers[1] if not regs.isError() else 65535
    rw = _i16(regs.registers[2]) if not regs.isError() else -1
    bits = coils.bits[:4] if not coils.isError() else [None] * 4
    return {
        "online": True, "plc_ip": ip,
        "temperature": round(rt / 10.0, 1) if (ok["temp_sensor"] and rt > -500 and rt != -999) else None,
        "light_lux": rl if (ok["ldr_sensor"] and 0 <= rl < 65535 and os.getenv("LIGHT_SENSOR_MODE", "digital") == "lux") else None,
        "light_state": ("Bright" if rl == 1 else "Dark") if (ok["ldr_sensor"] and rl in (0,1) and os.getenv("LIGHT_SENSOR_MODE", "digital") == "digital") else None,
        "water_level": rw if (ok["water_sensor"] and 0 <= rw <= 100) else None,
        "relays": {CH_NAME[i]: (bool(bits[i]) if bits[i] is not None else None) for i in range(4)},
        "servo_angle": min(90, hregs.registers[0]) if not hregs.isError() else None,
        "hw_mask": hm, "sensors_connected": ok,
    }


# --- AUTONOMOUS ENVIRONMENT CONTROLLER ---
def engage_autonomous_environment(gh: Dict[str, Any], st: Dict[str, Any], plan: Dict[str, Any]) -> Dict[str, Any]:
    gh_id, ip = gh["id"], gh["plc_ip"]
    cl, fert = plan["climate"], plan["fertigation"]
    now_ts = time.time()

    if str(gh_id) != os.getenv("LIVE_GREENHOUSE_ID", "") or not bool(gh.get("auto_pilot", 0)) or not plan.get("profile_verified", False) or os.getenv("AUTO_PROFILE_APPROVED", "false").lower() != "true":
        return {"enabled": False, "state": "PAUSED", "last_sync": datetime.now().strftime("%H:%M:%S"), "summary_si": "AI Auto-Pilot තාවකාලිකව නවතා ඇත.", "summary_en": "AI Auto-Pilot paused.", "decisions": []}
    if now_ts < manual_override_until.get(gh_id, 0):
        rem = int(manual_override_until[gh_id] - now_ts)
        return {"enabled": True, "state": "MANUAL_HOLD", "last_sync": datetime.now().strftime("%H:%M:%S"), "summary_si": f"Manual/Voice Hold ({rem}s).", "summary_en": f"Manual hold ({rem}s).", "decisions": []}
    if not st["online"]:
        return {
            "enabled": True, "state": "WAITING_PLC", "last_sync": datetime.now().strftime("%H:%M:%S"),
            "summary_si": f"{plan['crop']} ({plan['emulated_country']}) ඉලක්ක සූදානම් — ESP32 PLC ({ip}) සම්බන්ධ වූ ගමන් ක්‍රියාත්මක වේ.",
            "summary_en": f"AI targets ready for {plan['crop']} — waiting for ESP32 PLC ({ip}).",
            "decisions": [
                {"channel": "Y0_FAN", "status": "STANDBY", "si": f"උෂ්ණත්වය > {cl['fan_trigger_c']}°C නම් Fan ON", "en": f"Fan ON if Temp > {cl['fan_trigger_c']}°C"},
                {"channel": "Y1_PUMP", "status": "STANDBY", "si": f"තෙතමනය < {cl['water_min_pct']}% නම් Pump ON", "en": f"Pump ON if Moisture < {cl['water_min_pct']}%"},
                {"channel": "SERVO", "status": "STANDBY", "si": f"ආලෝකය > {cl['shade_trigger_lux']} Lux නම් Shade 90°", "en": f"Shade 90° if Light > {cl['shade_trigger_lux']} Lux"},
                {"channel": "Y2_FERT", "status": "ADJUSTED" if fert["disease_adjusted"] else "STANDBY", "si": f"{fert['doses_per_day']}x/දිනට • {fert['grams_per_dose']}g/වාරය", "en": f"{fert['doses_per_day']}x/day • {fert['grams_per_dose']}g/dose"},
            ],
        }

    decisions = []
    temp, water, lux = st["temperature"], st["water_level"], st["light_lux"]
    if temp is not None and 0 in ENABLED_CHANNELS:
        cur = st["relays"].get("Y0_FAN")
        want = True if temp > cl["fan_trigger_c"] else (False if temp < cl["fan_trigger_c"] - 1.5 else bool(cur))
        matching = set()
        for r in _fetch_enriched_rules(gh, plan["growth_day"]):
            if r["source"] == "AI Auto" or r["validation"]["verdict"] == "INCORRECT" or r["device"] != "Y0_FAN" or r["sensor"].lower() != "temperature": continue
            v=float(r["threshold"]); op=r["operator"]
            if ((op==">" and temp>v) or (op=="<" and temp<v) or (op==">=" and temp>=v) or (op=="<=" and temp<=v)) and r["action"] in ("ON","OFF"): matching.add(r["action"])
        if len(matching)==1: want = "ON" in matching
        if len(matching)>1: want = bool(cur) # hold on conflict; do not oscillate
        if cur != want and _write_coil(ip, 0, want): st["relays"]["Y0_FAN"] = want
        decisions.append({"channel": "Y0_FAN", "status": "ACTIVE" if st["relays"].get("Y0_FAN") else "STANDBY", "si": f"Temp {temp}°C → Fan {'ON' if want else 'OFF'}", "en": f"Temp {temp}°C → Fan {'ON' if want else 'OFF'}"})
    else:
        if st["relays"].get("Y0_FAN") is True: _write_coil(ip,0,False)
        decisions.append({"channel": "Y0_FAN", "status": "NO_SENSOR", "si": "Temp සෙන්සරය නැත", "en": "Temp sensor N/C"})

    if water is not None and 1 in ENABLED_CHANNELS:
        cur = st["relays"].get("Y1_PUMP")
        want = True if water < cl["water_min_pct"] else (False if water >= cl["water_max_pct"] else bool(cur))
        if cur != want and _write_coil(ip, 1, want): st["relays"]["Y1_PUMP"] = want
        decisions.append({"channel": "Y1_PUMP", "status": "ACTIVE" if want else "OPTIMAL", "si": f"Water {water}% → Pump {'ON' if want else 'OFF'}", "en": f"Water {water}% → Pump {'ON' if want else 'OFF'}"})
    else:
        decisions.append({"channel": "Y1_PUMP", "status": "NO_SENSOR", "si": "Water සෙන්සරය නැත", "en": "Water sensor N/C"})

    if lux is not None:
        ang, grow = (90, False) if lux > cl["shade_trigger_lux"] else ((45, False) if lux > int(cl["shade_trigger_lux"] * 0.85) else ((0, True) if lux < cl["lux_min"] else (0, False)))
        if st["servo_angle"] != ang and _write_servo(ip, ang): st["servo_angle"] = ang
        if st["relays"].get("Y3_AUX") != grow and _write_coil(ip, 3, grow): st["relays"]["Y3_AUX"] = grow
        decisions.append({"channel": "SERVO", "status": "ACTIVE" if (ang > 0 or grow) else "OPTIMAL", "si": f"{lux} Lux → Shade {ang}° / Light {'ON' if grow else 'OFF'}", "en": f"{lux} Lux → Shade {ang}° / Light {'ON' if grow else 'OFF'}"})
    else:
        decisions.append({"channel": "SERVO", "status": "NO_SENSOR", "si": "LDR සෙන්සරය නැත", "en": "LDR sensor N/C"})

    now_dt = datetime.now()
    # Dosing is advisory until calibrated flow, tank interlock and dosing limits are installed.
    want_fert = False
    if st["relays"].get("Y2_FERT") != want_fert and _write_coil(ip, 2, want_fert): st["relays"]["Y2_FERT"] = want_fert
    decisions.append({"channel": "Y2_FERT", "status": "ADJUSTED" if fert["disease_adjusted"] else ("ACTIVE" if want_fert else "SCHEDULED"), "si": f"{fert['grams_per_dose']}g/වාරය ({fert['doses_per_day']}x)", "en": f"{fert['grams_per_dose']}g/dose ({fert['doses_per_day']}x)"})

    return {
        "enabled": True, "state": "ACTIVE", "last_sync": now_dt.strftime("%H:%M:%S"),
        "summary_si": f"AI Auto-Pilot සක්‍රීයයි: {plan['crop']} ({plan['emulated_country']}, දින {plan['growth_day']})",
        "summary_en": f"AI Auto-Pilot Active: {plan['crop']} ({plan['emulated_country']}, Day {plan['growth_day']})",
        "decisions": decisions,
    }


def _fetch_enriched_rules(gh: Dict[str, Any], active_day: int) -> List[Dict[str, Any]]:
    c = _db(); rows = c.execute("SELECT * FROM rules WHERE greenhouse_id=? ORDER BY id DESC", (gh["id"],)).fetchall(); c.close()
    return [{**dict(r), "validation": validate_rule(ValidateReq(crop=gh["crop"], growth_day=active_day, sensor=r["sensor"], operator=r["operator"], threshold=r["threshold"], device=r["device"], action=r["action"]))} for r in rows]


def sync_greenhouse_cycle(gh: Dict[str, Any], log_telemetry: bool = True, actuate: bool = True) -> Dict[str, Any]:
    active_day = calc_growth_day(gh.get("planted_date"), gh.get("growth_day", 1))
    physical = str(gh["id"]) == os.getenv("LIVE_GREENHOUSE_ID", "")
    st = read_plc(gh["plc_ip"] if physical else "unassigned")
    plan = get_crop_plan(gh["crop"], active_day, gh.get("plant_count", 100), st["temperature"], st["water_level"], greenhouse_id=gh["id"])
    ap = engage_autonomous_environment({**gh, "growth_day": active_day}, st, plan) if actuate else {"enabled": bool(gh.get("auto_pilot")), "state": "MONITORING", "summary_en": "Background automation only; live control requires configuration", "summary_si": "පසුබිම් පාලනය", "decisions": []}
    if log_telemetry and st["online"]:
        try:
            c = _db(); r = st["relays"]
            c.execute("INSERT INTO telemetry_logs (greenhouse_id, timestamp, temperature, light_lux, water_level, relay_y0, relay_y1, relay_y2, relay_y3, hw_mask, light_state) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                      (gh["id"], datetime.now().strftime("%Y-%m-%d %H:%M:%S"), st["temperature"], st["light_lux"], st["water_level"],
                       int(r["Y0_FAN"]) if r["Y0_FAN"] is not None else None, int(r["Y1_PUMP"]) if r["Y1_PUMP"] is not None else None,
                       int(r["Y2_FERT"]) if r["Y2_FERT"] is not None else None, int(r["Y3_AUX"]) if r["Y3_AUX"] is not None else None, st["hw_mask"],st.get("light_state")))
            c.commit(); c.close()
        except Exception:
            pass
    return {"state": st, "plan": plan, "autopilot": ap, "active_day": active_day}


def _sync_all_sync(owner: Optional[str] = None):
    try:
        c = _db()
        rows = c.execute("SELECT * FROM greenhouses WHERE owner_username=?" if owner else "SELECT * FROM greenhouses", (owner,) if owner else ()).fetchall()
        c.close()
        for r in rows:
            try:
                g=dict(r)
                if LIVE_HARDWARE and str(g['id'])==os.getenv('LIVE_GREENHOUSE_ID','') and g['plc_ip']==ALLOWED_PLC_IP:
                    NETWORK.submit('heartbeat', 3, int(time.time()) % 65535 + 1)
                sync_greenhouse_cycle(g, log_telemetry=True)
            except Exception as exc: print('PLC cycle error:',type(exc).__name__)
    except Exception:
        pass


async def autonomous_loop():
    await asyncio.sleep(2)
    while True:
        await asyncio.to_thread(_sync_all_sync, None)
        await asyncio.sleep(10)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    os.makedirs(os.path.join("static", "captures"), exist_ok=True)
    t1 = asyncio.create_task(vision_background_loop())
    t2 = asyncio.create_task(autonomous_loop())
    print(f"[STARTUP] ThuruNet Disease AI & Autonomous Server Ready (DB: {DB_PATH})")
    yield
    t1.cancel(); t2.cancel()


app = FastAPI(title="ThuruNet (තුරුනෙට්) Smart Greenhouse & Disease AI API", version="8.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
os.makedirs(os.path.join("static", "captures"), exist_ok=True)

app.include_router(vision_router)
app.include_router(scheduler_router)


def _owned_gh(gh_id: int, uname: str) -> Dict[str, Any]:
    c = _db(); row = c.execute("SELECT * FROM greenhouses WHERE id=? AND owner_username=?", (gh_id, uname)).fetchone(); c.close()
    if not row: raise HTTPException(404, "Greenhouse not found")
    d = dict(row); d["growth_day"] = calc_growth_day(d.get("planted_date"), d.get("growth_day", 1))
    return d


@app.get("/api/v1/greenhouses/{gh_id}/network")
def network_status(gh_id: int, user=Depends(current_user)):
    gh = _owned_gh(gh_id, user["username"])
    assigned = LIVE_HARDWARE and str(gh_id) == NETWORK.greenhouse_id and gh["plc_ip"] == ALLOWED_PLC_IP
    return {"assigned": assigned, "mode": "live" if assigned else "disabled", "gateway": NETWORK.snapshot() if assigned else None,
            "qos": "application-level priority queue", "failover": "configured endpoint selection; not Ethernet switching"}

@app.get("/")
def root(): return {"system": "ThuruNet (තුරුනෙට්) Smart Greenhouse & Disease AI", "version": "8.0.0", "status": "online"}

@app.get("/api/v1/crops")
def crops(): return {"crops": [{"name": k, "category": v["cat"], "best_country": v["best"], "cycle_days": v["cycle"]} for k, v in WORLD_CROPS.items()]}

@app.post("/api/v1/auth/register")
async def register(req: RegisterReq):
    u = req.username.strip().lower(); c = _db()
    try:
        c.execute("INSERT INTO users (username, full_name, password_hash) VALUES (?,?,?)", (u, req.full_name.strip(), hash_pw(req.password))); c.commit()
    except sqlite3.IntegrityError:
        c.close(); raise HTTPException(409, "Username already exists / මෙම Username එක දැනටමත් ඇත")
    c.close()
    return {"ok": True, "token": make_token(u, req.full_name.strip()), "user": {"username": u, "full_name": req.full_name.strip()}}

@app.post("/api/v1/auth/login")
async def login(req: LoginReq):
    u = req.username.strip().lower(); c = _db()
    r = c.execute("SELECT username, full_name, password_hash FROM users WHERE username=?", (u,)).fetchone(); c.close()
    if not r or not verify_pw(req.password, r["password_hash"]): raise HTTPException(401, "Invalid credentials / Username හෝ Password වැරදියි")
    return {"ok": True, "token": make_token(r["username"], r["full_name"]), "user": {"username": r["username"], "full_name": r["full_name"]}}

@app.get("/api/v1/greenhouses")
def list_gh(user=Depends(current_user)):
    c = _db(); rows = c.execute("SELECT * FROM greenhouses WHERE owner_username=? ORDER BY id DESC", (user["username"],)).fetchall(); c.close()
    out = []
    for r in rows:
        d = dict(r)
        d["growth_day"] = calc_growth_day(d.get("planted_date"), d.get("growth_day", 1))
        d["auto_pilot"] = bool(d.get("auto_pilot", 1))
        d["climate_plan"] = get_crop_plan(d["crop"], d["growth_day"], d.get("plant_count", 100), greenhouse_id=d["id"])
        out.append(d)
    return {"greenhouses": out}

@app.post("/api/v1/greenhouses")
def create_gh(req: GhCreate, user=Depends(current_user)):
    if not req.crop.strip() or len(req.crop.strip())>80: raise HTTPException(400,"Invalid crop name")
    if req.auto_pilot and not _resolve_crop_key(req.crop): raise HTTPException(409,"Custom crop targets require review before automation")
    if not 1 <= req.plant_count <= 100000: raise HTTPException(400, "Invalid plant count")
    try:
        pdate = date.fromisoformat(req.planted_date[:10]).isoformat() if req.planted_date else (date.today()-timedelta(days=max(0,(req.growth_day or 1)-1))).isoformat()
        if pdate > date.today().isoformat(): raise ValueError()
    except (ValueError, OverflowError): raise HTTPException(400, "Invalid planting date")
    active_day = calc_growth_day(pdate, req.growth_day or 1)
    plan = get_crop_plan(req.crop, active_day, req.plant_count); cl = plan["climate"]
    c = _db(); cur = c.cursor()
    if LIVE_HARDWARE and cur.execute("SELECT 1 FROM greenhouses WHERE plc_ip=?",(req.plc_ip.strip(),)).fetchone(): c.close(); raise HTTPException(409,"PLC already assigned")
    cur.execute("INSERT INTO greenhouses (owner_username, name, location, plc_ip, slave_id, crop, country, growth_day, daily_summary, plant_count, planted_date, auto_pilot) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                (user["username"], req.name.strip(), req.location.strip(), req.plc_ip.strip(), req.slave_id, req.crop.strip(), plan["emulated_country"], active_day, f"Auto-Emulating {plan['emulated_country']}", req.plant_count, pdate, 1 if req.auto_pilot else 0))
    gid = cur.lastrowid
    cur.execute("INSERT INTO rules (greenhouse_id, source, sensor, operator, threshold, unit, device, action, qos) VALUES (?,'AI Auto','Temperature','>',?,'°C','Y0_FAN','ON','HIGH'),(?,'AI Auto','Water Level','<',?,'%','Y1_PUMP','ON','HIGH'),(?,'AI Auto','Light','>',?,'Lux','SERVO','90','NORMAL')",
                (gid, cl["fan_trigger_c"], gid, cl["water_min_pct"], gid, cl["shade_trigger_lux"]))
    c.commit(); row = dict(cur.execute("SELECT * FROM greenhouses WHERE id=?", (gid,)).fetchone()); c.close()
    cycle = sync_greenhouse_cycle(row, log_telemetry=True)
    row["growth_day"], row["auto_pilot"] = cycle["active_day"], bool(row.get("auto_pilot", 1))
    return {"ok": True, "greenhouse": {**row, "climate_plan": cycle["plan"]}}

@app.post("/api/v1/greenhouses/{gh_id}/autopilot")
def set_autopilot(gh_id: int, req: AutoPilotReq, user=Depends(current_user)):
    gh = _owned_gh(gh_id, user["username"])
    if req.enabled and not _resolve_crop_key(gh["crop"]): raise HTTPException(409,"Custom crop targets require review before automation")
    c = _db(); c.execute("UPDATE greenhouses SET auto_pilot=? WHERE id=? AND owner_username=?", (1 if req.enabled else 0, gh_id, user["username"])); c.commit(); c.close()
    if req.enabled: manual_override_until.pop(gh_id, None)
    gh["auto_pilot"] = 1 if req.enabled else 0
    if not req.enabled and str(gh_id)==os.getenv("LIVE_GREENHOUSE_ID", ""):
        for ch in range(4): _write_coil(gh["plc_ip"],ch,False)
    return {"ok": True, "auto_pilot": req.enabled, "autopilot": sync_greenhouse_cycle(gh, False)["autopilot"]}

@app.post("/api/v1/greenhouses/{gh_id}/sync-now")
def sync_now(gh_id: int, user=Depends(current_user)):
    gh = _owned_gh(gh_id, user["username"]); manual_override_until.pop(gh_id, None)
    cy = sync_greenhouse_cycle(gh, True)
    return {"ok": True, "autopilot": cy["autopilot"], "online": cy["state"]["online"]}

@app.delete("/api/v1/greenhouses/{gh_id}")
def delete_gh(gh_id: int, user=Depends(current_user)):
    c = _db(); cur = c.execute("DELETE FROM greenhouses WHERE id=? AND owner_username=?", (gh_id, user["username"]))
    if cur.rowcount == 0: c.close(); raise HTTPException(404, "Not found")
    c.execute("DELETE FROM rules WHERE greenhouse_id=?", (gh_id,))
    c.execute("DELETE FROM fertilizer_adjustments WHERE greenhouse_id=?", (gh_id,))
    c.commit(); c.close()
    return {"ok": True}

@app.get("/api/v1/greenhouses/{gh_id}/telemetry")
def telemetry(gh_id: int, user=Depends(current_user)):
    gh = _owned_gh(gh_id, user["username"])
    cy = sync_greenhouse_cycle(gh, False, actuate=False)
    st, plan, ap = cy["state"], cy["plan"], cy["autopilot"]
    enriched_rules = _fetch_enriched_rules(gh, cy["active_day"])
    yield_fc = compute_yield_forecast(gh, plan, enriched_rules, st)
    cl = plan["climate"]

    # Merge Disease Alerts + Hardware Alerts
    alerts = list(get_active_disease_alerts(gh["id"]))
    if not st["online"]:
        alerts.append({"severity": "critical", "title_si": f"Micro-PLC සම්බන්ධ නැත ({gh['plc_ip']})", "title_en": f"Micro-PLC Offline ({gh['plc_ip']})", "detail_si": "ESP32 Wi-Fi සහ IP ලිපිනය පරීක්ෂා කරන්න.", "detail_en": "Check ESP32 Wi-Fi and IP."})
    else:
        sc = st["sensors_connected"]
        if not sc["temp_sensor"]: alerts.append({"severity": "warning", "title_si": "උෂ්ණත්ව සෙන්සරය නැත", "title_en": "Temp Sensor Not Set", "detail_si": "GPIO 4 සෙන්සරය නැත.", "detail_en": "GPIO 4 probe missing."})
        elif st["temperature"] is not None and st["temperature"] > cl["fan_trigger_c"]: alerts.append({"severity": "critical", "title_si": f"අධික උෂ්ණත්වය ({st['temperature']}°C)", "title_en": f"High Temp ({st['temperature']}°C)", "detail_si": "උෂ්ණත්ව සීමාව ඉක්මවා ඇත. Fan තත්ත්වය පරීක්ෂා කරන්න.", "detail_en": "Above configured fan threshold; check actual relay state."})
        if not sc["water_sensor"]: alerts.append({"severity": "warning", "title_si": "ජල සෙන්සරය නැත", "title_en": "Water Sensor Not Set", "detail_si": "GPIO 35 සෙන්සරය නැත.", "detail_en": "GPIO 35 sensor missing."})
        elif st["water_level"] is not None and st["water_level"] < cl["water_min_pct"]: alerts.append({"severity": "critical", "title_si": f"තෙතමනය අඩුයි ({st['water_level']}%)", "title_en": f"Low Moisture ({st['water_level']}%)", "detail_si": "තෙතමන සීමාවට වඩා අඩුයි. වාරිමාර්ග පරීක්ෂා කරන්න.", "detail_en": "Below configured moisture target; inspect irrigation."})

    return {**st, "greenhouse_id": gh_id, "growth_day": cy["active_day"], "planted_date": gh.get("planted_date"), "auto_pilot": bool(gh.get("auto_pilot", 1)), "autopilot_status": ap, "climate_plan": plan, "yield_forecast": yield_fc, "alerts": alerts}

@app.get("/api/v1/greenhouses/{gh_id}/telemetry/history")
def history(gh_id: int, limit: int = 30, user=Depends(current_user)):
    _owned_gh(gh_id, user["username"])
    c = _db(); rows = c.execute("SELECT timestamp, temperature, light_lux, water_level FROM telemetry_logs WHERE greenhouse_id=? ORDER BY id DESC LIMIT ?", (gh_id, limit)).fetchall(); c.close()
    return {"history": [{"timestamp": r["timestamp"], "time": r["timestamp"][11:16], "temperature": r["temperature"], "light_lux": r["light_lux"], "water_level": r["water_level"]} for r in reversed(rows)]}

@app.post("/api/v1/blocks/validate")
def validate_ep(req: ValidateReq, user=Depends(current_user)): return validate_rule(req)

@app.get("/api/v1/greenhouses/{gh_id}/rules")
def get_rules(gh_id: int, user=Depends(current_user)):
    gh = _owned_gh(gh_id, user["username"])
    return {"rules": _fetch_enriched_rules(gh, gh["growth_day"])}

@app.post("/api/v1/greenhouses/{gh_id}/rules")
def add_rule(gh_id: int, req: RuleReq, user=Depends(current_user)):
    gh = _owned_gh(gh_id, user["username"])
    v = validate_rule(ValidateReq(crop=gh["crop"], growth_day=gh["growth_day"], sensor=req.sensor, operator=req.operator, threshold=req.threshold, device=req.device, action=req.action))
    if v["verdict"] == "INCORRECT": raise HTTPException(400, "Rule rejected by validation")
    c = _db(); cur = c.execute("INSERT INTO rules (greenhouse_id, source, sensor, operator, threshold, unit, device, action, qos) VALUES (?,?,?,?,?,?,?,?,?)", (gh_id, req.source, req.sensor, req.operator, req.threshold, req.unit, req.device, req.action, req.qos))
    c.commit(); rid = cur.lastrowid; c.close()
    return {"ok": True, "rule_id": rid, "validation": v}

@app.delete("/api/v1/greenhouses/{gh_id}/rules/{rule_id}")
def del_rule(gh_id: int, rule_id: int, user=Depends(current_user)):
    _owned_gh(gh_id, user["username"])
    c = _db(); c.execute("DELETE FROM rules WHERE id=? AND greenhouse_id=?", (rule_id, gh_id)); c.commit(); c.close()
    return {"ok": True}

@app.post("/api/v1/greenhouses/{gh_id}/plc/relay")
def set_relay(gh_id: int, cmd: RelayReq, user=Depends(current_user)):
    gh = _owned_gh(gh_id, user["username"])
    ch = RELAY_MAP.get(cmd.channel.strip().upper(), -1) if isinstance(cmd.channel, str) else cmd.channel
    if ch not in (0, 1, 2, 3): raise HTTPException(400, "Invalid relay")
    if cmd.state and ch not in ENABLED_CHANNELS: raise HTTPException(409,"Output is reserved or not commissioned")
    lbl = CH_NAME[ch]; sent = str(gh_id)==os.getenv("LIVE_GREENHOUSE_ID", "") and _write_coil(gh["plc_ip"], ch, cmd.state)
    if sent: manual_override_until[gh_id] = time.time() + 120
    log_task(f"Manual: {lbl} -> {'ON' if cmd.state else 'OFF'}", lbl, "Completed" if sent else "PLC Offline", gh_id)
    return {"ok": sent, "message_si": f"{lbl} {'ON' if cmd.state else 'OFF'} කළා" if sent else f"PLC සම්බන්ධ නැත ({gh['plc_ip']})", "message_en": f"{lbl} {'ON' if cmd.state else 'OFF'}" if sent else f"PLC Offline ({gh['plc_ip']})"}

@app.post("/api/v1/greenhouses/{gh_id}/plc/servo")
def set_servo(gh_id: int, cmd: ServoReq, user=Depends(current_user)):
    gh = _owned_gh(gh_id, user["username"]); ang = max(0, min(90, cmd.angle))
    sent = str(gh_id)==os.getenv("LIVE_GREENHOUSE_ID", "") and _write_servo(gh["plc_ip"], ang)
    if sent: manual_override_until[gh_id] = time.time() + 120
    return {"ok": sent, "message_si": f"Shade Net {ang}°" if sent else f"PLC සම්බන්ධ නැත ({gh['plc_ip']})", "message_en": f"Shade {ang}°" if sent else f"PLC Offline ({gh['plc_ip']})"}

@app.post("/api/v1/greenhouses/{gh_id}/voice/transcribe")
async def transcribe_voice(gh_id: int, request: Request, user=Depends(current_user)):
    _owned_gh(gh_id, user["username"])
    from .audio_transcript import receive
    return await receive(request)


@app.post("/api/v1/greenhouses/{gh_id}/voice")
def voice(gh_id: int, req: VoiceReq, user=Depends(current_user)):
    gh = _owned_gh(gh_id, user["username"]); t = req.transcript.strip().lower()
    if not t or len(t)>500: raise HTTPException(400, "Invalid command")
    from .voice_intent import parse
    intent = parse(t)
    from .voice_status import topic, reply
    field = topic(t, intent["kind"])
    if field:
        assigned = bool(LIVE_HARDWARE and str(gh_id)==str(NETWORK.greenhouse_id) and gh["plc_ip"]==ALLOWED_PLC_IP)
        return reply(gh["name"], field, read_plc(gh["plc_ip"]) if assigned else {}, assigned)
    if intent["kind"] == "draft":
        return {"ok": True, "drafts": intent["rules"], "message_en": "Draft only. Review and save each rule in Block Studio.", "message_si": "කෙටුම්පතක් පමණි. Block Studio තුළ එක් එක් නීතිය පරීක්ෂා කර සුරකින්න."}
    if intent["kind"] == "clarify":
        return {"ok": False, "message_en": "No action. Specify one device and ON/OFF or a clear fan temperature rule. Timers are unsupported.", "message_si": "කිසිවක් කළේ නැත. උපාංගය සහ ON/OFF හෝ පංකා උෂ්ණත්ව නීතිය පැහැදිලි කරන්න."}
    if intent["kind"] == "confirm":
        ch, on = intent["channel"], intent["state"]
        return {"ok": True,"requires_confirmation":True,"channel":ch,"state":on,"message_en":f"Confirm {CH_NAME[ch]} {'ON' if on else 'OFF'}", "message_si":f"{CH_NAME[ch]} {'ON' if on else 'OFF'} තහවුරු කරන්න"}
    # Unrestricted questions are advisory only; generated text cannot dispatch commands.
    if os.getenv("GEMINI_API_KEY") and os.getenv("GEMINI_MODEL"):
        try:
            from google import genai
            client=genai.Client(api_key=os.environ["GEMINI_API_KEY"])
            response=client.models.generate_content(model=os.environ["GEMINI_MODEL"], contents=f"Answer as a greenhouse advisory assistant. Do not claim to operate hardware. Crop: {gh['crop']}, day: {gh['growth_day']}. Request: {req.transcript}")
            return {"ok":True,"message_en":response.text,"message_si":response.text}
        except Exception: pass
    return {"ok":False,"message_en":"Unsupported or ambiguous command. Specify one device and ON/OFF, or ask for temperature/status.","message_si":"එක් උපකරණයක් සහ ON/OFF පැහැදිලිව කියන්න."}

@app.get("/api/v1/tasks/history")
def tasks(greenhouse_id: Optional[int] = None, limit: int = 40, user=Depends(current_user)):
    if greenhouse_id is not None: _owned_gh(greenhouse_id,user["username"])
    c = _db()
    rows = c.execute("SELECT t.* FROM task_history t JOIN greenhouses g ON t.greenhouse_id=g.id WHERE g.owner_username=? AND (? IS NULL OR g.id=?) ORDER BY t.id DESC LIMIT ?",(user["username"],greenhouse_id,greenhouse_id,max(1,min(limit,1000)))).fetchall()
    c.close()
    return {"tasks": [{"id": r["id"], "title": r["title"], "channel": r["channel"], "status": r["status"], "time": r["created_at"][-5:], "date": r["created_at"][:10]} for r in rows]}

from backend.portal_reports import install_reports
install_reports(app, _db, _owned_gh, current_user, get_crop_plan, compute_yield_forecast, _fetch_enriched_rules)


class GrowingNotesRequest(BaseModel):
    botanical: str = Field(default="", max_length=160)
    language: str = "en"


@app.post("/api/v1/greenhouses/{gh_id}/growing-notes")
async def growing_notes(gh_id: int, req: GrowingNotesRequest, user=Depends(current_user)):
    import httpx
    from backend.growing_notes import prompt, parse_notes
    gh = _owned_gh(gh_id, user["username"])
    key = os.getenv("TN_PLAN_KEY", os.getenv("GEMINI_API_KEY", "")).strip()
    model = os.getenv("GEMINI_MODEL", "").strip().removeprefix("models/")
    if not key or not re.fullmatch(r"gemini-[a-zA-Z0-9._-]+", model):
        raise HTTPException(503, "Crop drafts need a configured Gemini key and model.")
    body = {"contents": [{"parts": [{"text": prompt(gh["crop"], req.botanical, req.language)}]}],
            "generationConfig": {"responseMimeType": "application/json"}}
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            result = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": key}, json=body)
            result.raise_for_status()
            return {"notes": parse_notes(result.json())}
    except (httpx.HTTPError, ValueError, TypeError, KeyError, IndexError, AttributeError):
        raise HTTPException(502, "No usable draft returned.") from None
