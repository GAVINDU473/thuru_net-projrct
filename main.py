import asyncio
import os
import sqlite3
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Optional

import joblib
import numpy as np
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from pymodbus.client import ModbusTcpClient

from vision_routes import router as vision_router
from vision_scheduler import scheduler_router, vision_background_loop

load_dotenv()

# --- CONFIGURATION ---
PLC_IP = os.getenv("PLC_IP", "192.168.1.150")
PLC_PORT = 502
DB_PATH = "agrivoice_production.db"
MODEL_PATH = "agrivoice_ai_model.pkl"

# --- DATABASE SETUP (agrivoice_production.db) ---
def init_db():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS telemetry_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT NOT NULL,
            temperature REAL,
            light_lux REAL,
            water_level REAL,
            relay_y0 INTEGER,
            relay_y1 INTEGER,
            relay_y2 INTEGER,
            relay_y3 INTEGER
        )
        """
    )
    conn.commit()
    conn.close()


# --- LOAD OPTIONAL ML MODEL (agrivoice_ai_model.pkl) ---
crop_ml_model = None
if os.path.exists(MODEL_PATH):
    try:
        crop_ml_model = joblib.load(MODEL_PATH)
        print(f"[STARTUP] Loaded ML model from {MODEL_PATH}")
    except Exception as exc:
        print(f"[STARTUP] ML model load skipped: {exc}")


# --- FASTAPI LIFESPAN (STARTS DB + DUAL-MODE VISION SCHEDULER) ---
@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    os.makedirs(os.path.join("static", "captures"), exist_ok=True)
    vision_task = asyncio.create_task(vision_background_loop())
    print("[STARTUP] AgriVoice API & 6-Tower Vision Scheduler running.")
    yield
    vision_task.cancel()


app = FastAPI(
    title="AgriVoice Smart Greenhouse Micro-PLC & AI Vision API",
    version="4.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

os.makedirs(os.path.join("static", "captures"), exist_ok=True)
app.mount("/static", StaticFiles(directory="static"), name="static")

# Include ESP32-CAM Vision AI & Block Studio Routers
app.include_router(vision_router)
app.include_router(scheduler_router)


# --- PYDANTIC SCHEMAS ---
class RelayCommand(BaseModel):
    channel: int  # 0=Y0_FAN, 1=Y1_WATER, 2=Y2_FERT, 3=Y3_LIGHT
    state: bool


class ServoCommand(BaseModel):
    angle: int  # 0 = Open, 90 = Closed


class CropPredictRequest(BaseModel):
    temperature: float
    humidity: float = 65.0
    light_lux: float = 40000.0
    water_level: float = 75.0
    growth_day: int = 24


# --- HELPER: READ MICRO-PLC VIA MODBUS TCP ---
def read_plc_state():
    client = ModbusTcpClient(PLC_IP, port=PLC_PORT, timeout=1.5)
    if not client.connect():
        return {
            "online": False,
            "plc_ip": PLC_IP,
            "temperature": 27.8,
            "light_lux": 42500,
            "water_level": 78,
            "relays": {"Y0_FAN": False, "Y1_WATER": True, "Y2_FERT": False, "Y3_LIGHT": False},
            "servo_angle": 0,
        }

    try:
        regs = client.read_input_registers(address=0, count=4)
        coils = client.read_coils(address=0, count=4)
        hregs = client.read_holding_registers(address=0, count=3)

        temp = round(regs.registers[0] / 10.0, 1) if not regs.isError() else 27.8
        light = regs.registers[1] if not regs.isError() else 42500
        water = regs.registers[2] if not regs.isError() else 78
        c_bits = coils.bits[:4] if not coils.isError() else [False, True, False, False]
        servo = hregs.registers[0] if not hregs.isError() else 0

        return {
            "online": True,
            "plc_ip": PLC_IP,
            "temperature": temp,
            "light_lux": light,
            "water_level": water,
            "relays": {
                "Y0_FAN": bool(c_bits[0]),
                "Y1_WATER": bool(c_bits[1]),
                "Y2_FERT": bool(c_bits[2]),
                "Y3_LIGHT": bool(c_bits[3]),
            },
            "servo_angle": servo,
        }
    finally:
        client.close()


# --- CORE ENDPOINTS ---
@app.get("/")
def root():
    return {
        "system": "AgriVoice Commercial ESP32 Micro-PLC",
        "status": "online",
        "plc_ip": PLC_IP,
        "docs": "/docs",
    }


@app.get("/api/v1/plc/status")
def get_plc_status():
    state = read_plc_state()
    try:
        conn = sqlite3.connect(DB_PATH)
        cur = conn.cursor()
        r = state["relays"]
        cur.execute(
            """
            INSERT INTO telemetry_logs (timestamp, temperature, light_lux, water_level, relay_y0, relay_y1, relay_y2, relay_y3)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                state["temperature"],
                state["light_lux"],
                state["water_level"],
                int(r["Y0_FAN"]),
                int(r["Y1_WATER"]),
                int(r["Y2_FERT"]),
                int(r["Y3_LIGHT"]),
            ),
        )
        conn.commit()
        conn.close()
    except Exception:
        pass
    return state


@app.post("/api/v1/plc/relay")
def control_relay(cmd: RelayCommand):
    if cmd.channel not in (0, 1, 2, 3):
        raise HTTPException(status_code=400, detail="Channel must be 0..3 (Y0..Y3)")

    client = ModbusTcpClient(PLC_IP, port=PLC_PORT, timeout=2)
    if not client.connect():
        return {"status": "simulated", "channel": cmd.channel, "state": cmd.state, "note": "PLC offline"}

    try:
        client.write_coil(address=cmd.channel, value=cmd.state)
        return {"status": "ok", "channel": cmd.channel, "state": cmd.state}
    finally:
        client.close()


@app.post("/api/v1/plc/servo")
def control_shade_servo(cmd: ServoCommand):
    angle = max(0, min(180, cmd.angle))
    client = ModbusTcpClient(PLC_IP, port=PLC_PORT, timeout=2)
    if not client.connect():
        return {"status": "simulated", "servo_angle": angle, "note": "PLC offline"}

    try:
        client.write_register(address=0, value=angle)
        return {"status": "ok", "servo_angle": angle}
    finally:
        client.close()


@app.post("/api/v1/ai/fertigation")
def predict_fertigation(req: CropPredictRequest):
    """Uses agrivoice_ai_model.pkl if available, else A/L Agriculture stage rules."""
    if crop_ml_model is not None:
        try:
            features = np.array([[req.temperature, req.humidity, req.light_lux, req.water_level, req.growth_day]])
            pred = crop_ml_model.predict(features)[0]
            return {"source": "agrivoice_ai_model.pkl", "recommendation": str(pred)}
        except Exception:
            pass

    if req.growth_day <= 10:
        dose = "Seedling Stage: Low EC (0.8 mS/cm) Albert's Solution - 2 min dosing"
    elif req.growth_day <= 28:
        dose = "Vegetative Stage: Standard EC (1.4 mS/cm) Albert's Solution - 4 min dosing"
    else:
        dose = "Harvest Ready Stage: Flush with clean water (EC < 0.6 mS/cm) before harvest"

    return {"source": "A/L_Agri_Rules", "growth_day": req.growth_day, "recommendation": dose}