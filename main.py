from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
import sqlite3
import hashlib
import joblib
import pandas as pd
import requests
from datetime import datetime
from pymodbus.client import ModbusTcpClient

app = FastAPI(title="AgriVoice Real-Time Industrial PLC, Agronomic & Fertilizer Server")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = "agrivoice_production.db"
model = joblib.load("agrivoice_ai_model.pkl")

COUNTRY_COORDS = {
    "Sri Lanka": (7.8731, 80.7718),
    "Japan": (36.2048, 138.2529),
    "Netherlands": (52.1326, 5.2913),
    "Iran": (32.4279, 53.6880),
    "Thailand": (15.8700, 100.9925),
}

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def hash_pw(password: str) -> str:
    return hashlib.sha256(password.encode()).hexdigest()

def init_db():
    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            full_name TEXT NOT NULL,
            password_hash TEXT NOT NULL
        )
    """)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS greenhouses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            owner_username TEXT NOT NULL,
            name TEXT NOT NULL,
            location TEXT NOT NULL,
            plc_ip TEXT NOT NULL,
            slave_id TEXT NOT NULL,
            crop TEXT NOT NULL,
            country TEXT NOT NULL,
            growth_day INTEGER NOT NULL,
            plant_count INTEGER NOT NULL DEFAULT 100,
            fertilizer_applied INTEGER NOT NULL DEFAULT 0,
            last_fertilized_date TEXT,
            daily_summary TEXT
        )
    """)
    # Safe migration for existing DBs
    cols = [r[1] for r in cur.execute("PRAGMA table_info(greenhouses)").fetchall()]
    if "plant_count" not in cols:
        cur.execute("ALTER TABLE greenhouses ADD COLUMN plant_count INTEGER NOT NULL DEFAULT 100")
    if "fertilizer_applied" not in cols:
        cur.execute("ALTER TABLE greenhouses ADD COLUMN fertilizer_applied INTEGER NOT NULL DEFAULT 0")
    if "last_fertilized_date" not in cols:
        cur.execute("ALTER TABLE greenhouses ADD COLUMN last_fertilized_date TEXT")

    cur.execute("""
        CREATE TABLE IF NOT EXISTS rules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            greenhouse_id INTEGER NOT NULL,
            source TEXT NOT NULL,
            sensor TEXT NOT NULL,
            operator TEXT NOT NULL,
            threshold REAL NOT NULL,
            unit TEXT NOT NULL,
            device TEXT NOT NULL,
            action TEXT NOT NULL,
            qos TEXT NOT NULL
        )
    """)
    cur.execute("SELECT * FROM users WHERE username = 'gavindu'")
    if not cur.fetchone():
        cur.execute(
            "INSERT INTO users (username, full_name, password_hash) VALUES (?, ?, ?)",
            ("gavindu", "Gavindu Samarakoon", hash_pw("admin123"))
        )
    conn.commit()
    conn.close()

init_db()

# --- SRI LANKA A/L AGRICULTURE NPK FERTILIZER ENGINE ---
def calculate_al_agri_fertilizer(crop: str, growth_day: int, plant_count: int):
    if growth_day <= 20:
        stage = "Seedling Stage (පැළ අවධිය: දින 1–20)"
        npk_grade = "NPK 10:30:10 (High Phosphorus - මූල පද්ධති වර්ධනයට)"
        grams_per_plant = 1.5
        water_ml_per_plant = 150
        interval_days = 7
    elif growth_day <= 50:
        stage = "Vegetative Stage (වර්ධක අවධිය: දින 21–50)"
        npk_grade = "NPK 30:10:10 (High Nitrogen - පත්‍ර හා කඳ වර්ධනයට)"
        grams_per_plant = 3.0
        water_ml_per_plant = 250
        interval_days = 7
    else:
        stage = "Flowering & Fruiting Stage (මල් හා ඵල අවධිය: දින 51+)"
        npk_grade = "NPK 10:10:30 (High Potassium - මල් හා ඵල වර්ධනයට)"
        grams_per_plant = 4.0
        water_ml_per_plant = 350
        interval_days = 10

    total_grams = round(plant_count * grams_per_plant, 1)
    total_liters_water = round((plant_count * water_ml_per_plant) / 1000.0, 2)
    is_due_today = (growth_day == 1) or (growth_day % interval_days == 0)

    return {
        "crop": crop,
        "growth_day": growth_day,
        "plant_count": plant_count,
        "stage": stage,
        "npk_grade": npk_grade,
        "grams_per_plant": grams_per_plant,
        "total_fertilizer_grams": total_grams,
        "dissolve_water_liters": total_liters_water,
        "interval_days": interval_days,
        "is_due_today": is_due_today
    }

# --- SCHEMAS ---
class AuthRequest(BaseModel):
    username: str
    password: str
    full_name: Optional[str] = "Greenhouse Owner"

class GreenhouseCreate(BaseModel):
    owner_username: str
    name: str
    location: str
    plc_ip: str
    slave_id: str
    crop: str
    country: str
    growth_day: int
    plant_count: int = 100

class RuleCreate(BaseModel):
    greenhouse_id: int
    source: str
    sensor: str
    operator: str
    threshold: float
    unit: str
    device: str
    action: str
    qos: str = "HIGH"

class CropSyncRequest(BaseModel):
    greenhouse_id: int
    crop: str
    country: str
    growth_day: int
    plant_count: Optional[int] = None

class ManualRelayRequest(BaseModel):
    fan_on: Optional[bool] = None
    pump_on: Optional[bool] = None
    fert_on: Optional[bool] = None
    shade_closed: Optional[bool] = None

class FertilizerStatusRequest(BaseModel):
    applied: bool

def fetch_live_ambient_temp(country: str) -> float:
    lat, lon = COUNTRY_COORDS.get(country, (7.8731, 80.7718))
    try:
        url = f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current_weather=true"
        res = requests.get(url, timeout=4).json()
        return float(res["current_weather"]["temperature"])
    except Exception:
        return 29.0

def enrich_greenhouse(gh_row, conn):
    gh_dict = dict(gh_row)
    gh_dict["rules"] = [dict(r) for r in conn.execute("SELECT * FROM rules WHERE greenhouse_id = ?", (gh_dict["id"],)).fetchall()]
    gh_dict["fertilizer_plan"] = calculate_al_agri_fertilizer(gh_dict["crop"], gh_dict["growth_day"], gh_dict["plant_count"])
    return gh_dict

def poll_and_control_plc(gh_id: int):
    conn = get_db()
    gh = conn.execute("SELECT * FROM greenhouses WHERE id = ?", (gh_id,)).fetchone()
    if not gh:
        conn.close()
        raise HTTPException(status_code=404, detail="Greenhouse not found")
    rules = [dict(r) for r in conn.execute("SELECT * FROM rules WHERE greenhouse_id = ?", (gh_id,)).fetchall()]
    conn.close()

    plc_ip = gh["plc_ip"].strip()
    client = ModbusTcpClient(plc_ip, port=502, timeout=1.2)
    if not client.connect():
        return {
            "online": False,
            "plc_ip": plc_ip,
            "message": f"ESP32 Micro-PLC at {plc_ip}:502 is offline. Connect hardware power & network.",
            "sensor_diagnostics": [
                {"key": "Temperature", "name": "DS18B20 Temp Probe", "pin": "X0 (GPIO 4)", "working": False, "value": None, "unit": "°C"},
                {"key": "Light", "name": "LDR Light Sensor", "pin": "AI0 (GPIO 34)", "working": False, "value": None, "unit": "Lux"},
                {"key": "Soil Moisture", "name": "Soil Moisture Probe", "pin": "AI1 (GPIO 35)", "working": False, "value": None, "unit": "%"}
            ],
            "equipment_diagnostics": [
                {"key": "fan", "name": "Cooling Fan (Relay Y0)", "pin": "GPIO 26", "working": False, "active": False},
                {"key": "pump", "name": "Water Pump (Relay Y1)", "pin": "GPIO 33", "working": False, "active": False},
                {"key": "fert", "name": "Fertilizer Dosing Pump (Relay Y2)", "pin": "GPIO 32", "working": False, "active": False},
                {"key": "shade", "name": "Shade Net Servo (HReg Y3)", "pin": "GPIO 27", "working": False, "active": False}
            ]
        }

    try:
        rr = client.read_input_registers(address=0, count=4)
        if rr.isError():
            raise Exception("Modbus Register Read Error")

        raw_temp, raw_light, raw_soil, hw_mask = rr.registers

        temp_ok = bool((hw_mask & 1) and raw_temp != -999)
        light_ok = bool((hw_mask & 2) and raw_light >= 0)
        soil_ok = bool((hw_mask & 4) and raw_soil >= 0)

        live_temp = round(raw_temp / 10.0, 1) if temp_ok else None
        live_light = int(raw_light) if light_ok else None
        live_soil = int(raw_soil) if soil_ok else None

        sensor_values = {}
        if temp_ok: sensor_values["Temperature"] = live_temp
        if light_ok: sensor_values["Light"] = live_light
        if soil_ok: sensor_values["Soil Moisture"] = live_soil

        for r in rules:
            s_val = sensor_values.get(r["sensor"])
            if s_val is not None:
                triggered = (s_val > r["threshold"]) if r["operator"] == ">" else (s_val < r["threshold"])
                if triggered:
                    if r["device"] == "Cooling fan":
                        client.write_coil(address=0, value=(r["action"] == "ON"))
                    elif r["device"] == "Water pump":
                        client.write_coil(address=1, value=(r["action"] == "ON"))
                    elif r["device"] == "Fertilizer pump":
                        client.write_coil(address=2, value=(r["action"] == "ON"))
                    elif r["device"] == "Shade net":
                        client.write_register(address=0, value=90 if r["action"] == "CLOSE" else 0)

        coils = client.read_coils(address=0, count=3)
        hreg = client.read_holding_registers(address=0, count=1)
        fan_on = bool(coils.bits[0]) if not coils.isError() else False
        pump_on = bool(coils.bits[1]) if not coils.isError() else False
        fert_on = bool(coils.bits[2]) if not coils.isError() else False
        shade_closed = (hreg.registers[0] > 45) if not hreg.isError() else False

        return {
            "online": True,
            "plc_ip": plc_ip,
            "message": "Modbus TCP Hardware Bus Active",
            "sensor_diagnostics": [
                {"key": "Temperature", "name": "DS18B20 Temp Probe", "pin": "X0 (GPIO 4)", "working": temp_ok, "value": live_temp, "unit": "°C"},
                {"key": "Light", "name": "LDR Light Sensor", "pin": "AI0 (GPIO 34)", "working": light_ok, "value": live_light, "unit": "Lux"},
                {"key": "Soil Moisture", "name": "Soil Moisture Probe", "pin": "AI1 (GPIO 35)", "working": soil_ok, "value": live_soil, "unit": "%"}
            ],
            "equipment_diagnostics": [
                {"key": "fan", "name": "Cooling Fan (Relay Y0)", "pin": "GPIO 26", "working": bool(hw_mask & 8), "active": fan_on},
                {"key": "pump", "name": "Water Pump (Relay Y1)", "pin": "GPIO 33", "working": bool(hw_mask & 16), "active": pump_on},
                {"key": "fert", "name": "Fertilizer Dosing Pump (Relay Y2)", "pin": "GPIO 32", "working": bool(hw_mask & 32), "active": fert_on},
                {"key": "shade", "name": "Shade Net Servo (HReg Y3)", "pin": "GPIO 27", "working": bool(hw_mask & 64), "active": shade_closed}
            ]
        }
    finally:
        client.close()

# --- AUTH ---
@app.post("/api/auth/register")
def register(req: AuthRequest):
    conn = get_db()
    try:
        conn.execute(
            "INSERT INTO users (username, full_name, password_hash) VALUES (?, ?, ?)",
            (req.username.strip().lower(), req.full_name, hash_pw(req.password))
        )
        conn.commit()
        return {"status": "ok", "username": req.username.strip().lower(), "full_name": req.full_name}
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=400, detail="Username already exists")
    finally:
        conn.close()

@app.post("/api/auth/login")
def login(req: AuthRequest):
    conn = get_db()
    user = conn.execute(
        "SELECT * FROM users WHERE username = ? AND password_hash = ?",
        (req.username.strip().lower(), hash_pw(req.password))
    ).fetchone()
    conn.close()
    if not user:
        raise HTTPException(status_code=401, detail="Invalid username or password")
    return {"status": "ok", "username": user["username"], "full_name": user["full_name"]}

# --- GREENHOUSES & FERTILIZER ---
@app.get("/api/greenhouses/{owner_username}")
def get_user_greenhouses(owner_username: str):
    conn = get_db()
    ghs = conn.execute("SELECT * FROM greenhouses WHERE owner_username = ?", (owner_username,)).fetchall()
    result = [enrich_greenhouse(gh, conn) for gh in ghs]
    conn.close()
    return result

@app.post("/api/greenhouses")
def create_greenhouse(req: GreenhouseCreate):
    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        """INSERT INTO greenhouses (owner_username, name, location, plc_ip, slave_id, crop, country, growth_day, plant_count, fertilizer_applied, daily_summary)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)""",
        (req.owner_username, req.name, req.location, req.plc_ip, req.slave_id, req.crop, req.country, req.growth_day, req.plant_count, "Initializing AI profile...")
    )
    gh_id = cur.lastrowid
    conn.commit()
    conn.close()
    return sync_ai_profile(CropSyncRequest(greenhouse_id=gh_id, crop=req.crop, country=req.country, growth_day=req.growth_day, plant_count=req.plant_count))

@app.post("/api/greenhouses/{gh_id}/fertilizer-status")
def update_fertilizer_status(gh_id: int, req: FertilizerStatusRequest):
    conn = get_db()
    applied_date = datetime.now().strftime("%Y-%m-%d %H:%M") if req.applied else None
    conn.execute(
        "UPDATE greenhouses SET fertilizer_applied = ?, last_fertilized_date = ? WHERE id = ?",
        (1 if req.applied else 0, applied_date, gh_id)
    )
    conn.commit()
    gh = conn.execute("SELECT * FROM greenhouses WHERE id = ?", (gh_id,)).fetchone()
    res = enrich_greenhouse(gh, conn)
    conn.close()
    return res

@app.delete("/api/greenhouses/{gh_id}")
def delete_greenhouse(gh_id: int):
    conn = get_db()
    conn.execute("DELETE FROM rules WHERE greenhouse_id = ?", (gh_id,))
    conn.execute("DELETE FROM greenhouses WHERE id = ?", (gh_id,))
    conn.commit()
    conn.close()
    return {"status": "deleted"}

@app.get("/api/hardware/live/{gh_id}")
def get_live_hardware(gh_id: int):
    return poll_and_control_plc(gh_id)

@app.post("/api/hardware/manual/{gh_id}")
def manual_relay_override(gh_id: int, req: ManualRelayRequest):
    conn = get_db()
    gh = conn.execute("SELECT * FROM greenhouses WHERE id = ?", (gh_id,)).fetchone()
    conn.close()
    if not gh:
        raise HTTPException(status_code=404, detail="Greenhouse not found")
    client = ModbusTcpClient(gh["plc_ip"].strip(), port=502, timeout=1.5)
    if not client.connect():
        raise HTTPException(status_code=503, detail=f"Cannot reach PLC at {gh['plc_ip']}")
    try:
        if req.fan_on is not None:
            client.write_coil(address=0, value=req.fan_on)
        if req.pump_on is not None:
            client.write_coil(address=1, value=req.pump_on)
        if req.fert_on is not None:
            client.write_coil(address=2, value=req.fert_on)
        if req.shade_closed is not None:
            client.write_register(address=0, value=90 if req.shade_closed else 0)
        return poll_and_control_plc(gh_id)
    finally:
        client.close()

@app.post("/api/ai/predict-profile")
def sync_ai_profile(req: CropSyncRequest):
    ambient_temp = fetch_live_ambient_temp(req.country)
    input_df = pd.DataFrame([{
        "Crop": req.crop,
        "Country": req.country,
        "Growth_Day": req.growth_day,
        "Ambient_Temp": ambient_temp
    }])
    opt_temp, opt_light, fan_trigger, shade_trigger = model.predict(input_df)[0]

    stage = "Seedling Phase" if req.growth_day <= 20 else ("Vegetative Phase" if req.growth_day <= 50 else "Flowering / Harvest Phase")
    summary = f"Synced {req.country} live weather ({ambient_temp}°C). {req.crop} ({stage}): Fan > {round(float(fan_trigger), 1)}°C, Shade > {int(shade_trigger)} Lux."

    conn = get_db()
    if req.plant_count is not None:
        conn.execute(
            "UPDATE greenhouses SET crop = ?, country = ?, growth_day = ?, plant_count = ?, daily_summary = ? WHERE id = ?",
            (req.crop, req.country, req.growth_day, req.plant_count, summary, req.greenhouse_id)
        )
    else:
        conn.execute(
            "UPDATE greenhouses SET crop = ?, country = ?, growth_day = ?, daily_summary = ? WHERE id = ?",
            (req.crop, req.country, req.growth_day, summary, req.greenhouse_id)
        )
    conn.execute("DELETE FROM rules WHERE greenhouse_id = ? AND source = 'AI Auto-Rule'", (req.greenhouse_id,))
    conn.execute(
        "INSERT INTO rules (greenhouse_id, source, sensor, operator, threshold, unit, device, action, qos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (req.greenhouse_id, "AI Auto-Rule", "Temperature", ">", round(float(fan_trigger), 1), "°C", "Cooling fan", "ON", "HIGH")
    )
    conn.execute(
        "INSERT INTO rules (greenhouse_id, source, sensor, operator, threshold, unit, device, action, qos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (req.greenhouse_id, "AI Auto-Rule", "Light", ">", int(shade_trigger), "Lux", "Shade net", "CLOSE", "NORMAL")
    )
    conn.commit()

    gh = conn.execute("SELECT * FROM greenhouses WHERE id = ?", (req.greenhouse_id,)).fetchone()
    res = enrich_greenhouse(gh, conn)
    conn.close()
    return res

@app.post("/api/rules")
def add_rule(req: RuleCreate):
    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO rules (greenhouse_id, source, sensor, operator, threshold, unit, device, action, qos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (req.greenhouse_id, req.source, req.sensor, req.operator, req.threshold, req.unit, req.device, req.action, req.qos)
    )
    rule_id = cur.lastrowid
    conn.commit()
    rule = dict(conn.execute("SELECT * FROM rules WHERE id = ?", (rule_id,)).fetchone())
    conn.close()
    return rule

@app.delete("/api/rules/{rule_id}")
def delete_rule(rule_id: int):
    conn = get_db()
    conn.execute("DELETE FROM rules WHERE id = ?", (rule_id,))
    conn.commit()
    conn.close()
    return {"status": "deleted"}