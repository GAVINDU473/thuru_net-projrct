import json
import os
import time
from typing import Any, Dict, List, Literal

import cv2
import numpy as np
import requests
from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from pydantic import BaseModel
from pymodbus.client import ModbusTcpClient

try:
    from google import genai
    from google.genai import types
    GENAI_AVAILABLE = True
except ImportError:
    GENAI_AVAILABLE = False

router = APIRouter(prefix="/api/v1", tags=["Vision AI & Block Studio"])

# --- CONFIGURATION ---
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")  # Google AI Studio Key එක මෙහි හෝ Env Var ලෙස දෙන්න
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
PLC_IP = os.getenv("PLC_IP", "192.168.1.150")

# 6-Tower Greenhouse ESP32-CAM IP ලිපින
CAMERA_NODES: Dict[str, str] = {
    "CAM1_T1_T3_Outer": "http://192.168.1.161/capture",
    "CAM2_T2_T4_Outer": "http://192.168.1.162/capture",
    "CAM3_T5_T3_Outer": "http://192.168.1.163/capture",
    "CAM4_T6_T4_Outer": "http://192.168.1.164/capture",
    "CAM5_Center_Top": "http://192.168.1.165/capture",
    "CAM6_Center_Bot": "http://192.168.1.166/capture",
}

CAPTURE_DIR = os.path.join("static", "captures")
os.makedirs(CAPTURE_DIR, exist_ok=True)
BLOCKS_STORE_FILE = "deployed_blocks.json"
BLOCKS_CODE_FILE = "deployed_plc_logic.py"

latest_zone_reports: Dict[str, Any] = {}


class PlantDiagnosis(BaseModel):
    plant_detected: bool
    crop_name: str
    growth_stage: Literal["Seedling", "Vegetative", "Harvest_Ready", "Flowering_Fruiting", "Unknown"]
    estimated_age_days: int
    is_healthy: bool
    disease_or_deficiency: str
    severity_percent: int
    treatment_sinhala: str
    recommended_plc_action: Literal[
        "NONE",
        "FAN_ON_REDUCE_HUMIDITY",
        "WATER_PUMP_ON",
        "FERTILIZER_CHECK",
        "SHADE_CLOSE",
        "ALERT_ONLY",
    ]


class BlockDeployPayload(BaseModel):
    project_name: str
    blocks: List[Dict[str, Any]]
    generated_code: str


def _get_genai_client():
    if GENAI_AVAILABLE and GEMINI_API_KEY and GEMINI_API_KEY != "YOUR_GEMINI_API_KEY":
        return genai.Client(api_key=GEMINI_API_KEY)
    return None


def edge_filter_image(image_bytes: bytes):
    np_arr = np.frombuffer(image_bytes, np.uint8)
    img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
    if img is None:
        return None, None, "Invalid JPEG image"

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    if float(np.mean(gray)) < 25.0:
        return None, img, "Too dark (Nighttime) - Skipped"

    resized = cv2.resize(img, (640, 480))
    ok, buf = cv2.imencode(".jpg", resized, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
    return (buf.tobytes() if ok else None), resized, "OK"


def local_opencv_fallback(img, crop_hint: str) -> PlantDiagnosis:
    """Gemini API Key නොමැති විට Local OpenCV මගින් මූලික පරීක්ෂාව සිදු කරයි."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    total_px = img.shape[0] * img.shape[1]
    green_mask = cv2.inRange(hsv, (30, 30, 30), (90, 255, 255))
    yellow_brown_mask = cv2.inRange(hsv, (10, 45, 45), (29, 255, 255))

    green_ratio = float(np.sum(green_mask > 0)) / total_px
    spot_ratio = float(np.sum(yellow_brown_mask > 0)) / total_px

    if green_ratio < 0.04:
        return PlantDiagnosis(
            plant_detected=False,
            crop_name=crop_hint,
            growth_stage="Unknown",
            estimated_age_days=0,
            is_healthy=True,
            disease_or_deficiency="No plant foliage detected",
            severity_percent=0,
            treatment_sinhala="රාමුව තුළ පැළ කොළ පැහැදිලිව නොපෙනේ. කැමරා කෝණය පරීක්ෂා කරන්න.",
            recommended_plc_action="NONE",
        )

    if green_ratio < 0.14:
        stage, age = "Seedling", 9
    elif green_ratio < 0.35:
        stage, age = "Vegetative", 22
    else:
        stage, age = "Harvest_Ready", 35

    if spot_ratio > 0.04:
        severity = min(95, int(spot_ratio * 250))
        return PlantDiagnosis(
            plant_detected=True,
            crop_name=crop_hint,
            growth_stage=stage,
            estimated_age_days=age,
            is_healthy=False,
            disease_or_deficiency="Leaf Tip Burn / Chlorosis (Edge Scan)",
            severity_percent=severity,
            treatment_sinhala="පත්‍රවල කහ/දුඹුරු පැල්ලම් හඳුනාගත්තා. වාතාශ්‍රය වැඩි කර පෝෂක ද්‍රාවණය (EC/pH) පරීක්ෂා කරන්න.",
            recommended_plc_action="FAN_ON_REDUCE_HUMIDITY",
        )

    return PlantDiagnosis(
        plant_detected=True,
        crop_name=crop_hint,
        growth_stage=stage,
        estimated_age_days=age,
        is_healthy=True,
        disease_or_deficiency="Healthy (නිරෝගී)",
        severity_percent=0,
        treatment_sinhala="වගාව නිරෝගී මට්ටමේ පවතී. සාමාන්‍ය ජල හා පොහොර චක්‍රය පවත්වාගෙන යන්න.",
        recommended_plc_action="NONE",
    )


def trigger_plc_from_ai(action: str, age_days: int, is_healthy: bool) -> str:
    mb = ModbusTcpClient(PLC_IP, port=502, timeout=2)
    if not mb.connect():
        return f"PLC Offline ({action} queued)"

    try:
        # 2.4" TFT තිරයේ පෙන්වීමට Holding Registers යාවත්කාලීන කිරීම
        mb.write_register(address=1, value=max(0, age_days))
        mb.write_register(address=2, value=0 if is_healthy else 1)

        if action == "FAN_ON_REDUCE_HUMIDITY":
            mb.write_coil(address=0, value=True)
            return "Relay Y0 (Cooling Fan) ON"
        if action == "WATER_PUMP_ON":
            mb.write_coil(address=1, value=True)
            return "Relay Y1 (Water Pump) ON"
        if action == "FERTILIZER_CHECK":
            mb.write_coil(address=2, value=True)
            return "Relay Y2 (Fertilizer) ON"
        if action == "SHADE_CLOSE":
            mb.write_register(address=0, value=90)
            return "Shade Net Servo Closed (90°)"
        return "PLC Synced (No Relay Change)"
    except Exception as exc:
        return f"Modbus Error: {exc}"
    finally:
        mb.close()


def run_vision_pipeline(
    image_bytes: bytes,
    zone_id: str,
    crop_hint: str = "Hydroponic Grow Tower Lettuce",
    temp: float | None = None,
    soil: int | None = None,
):
    img_path = os.path.join(CAPTURE_DIR, f"{zone_id}.jpg")
    with open(img_path, "wb") as f:
        f.write(image_bytes)

    clean_jpeg, cv_img, status = edge_filter_image(image_bytes)
    if not clean_jpeg or cv_img is None:
        report = {
            "zone_id": zone_id,
            "status": "skipped",
            "reason": status,
            "image_url": f"/static/captures/{zone_id}.jpg?t={int(time.time())}",
            "timestamp": time.strftime("%H:%M:%S"),
            "engine": "Edge Filter",
        }
        latest_zone_reports[zone_id] = report
        return report

    client = _get_genai_client()
    engine_used = "Local OpenCV Edge (Add GEMINI_API_KEY for full AI)"

    if client:
        try:
            prompt = f"""
            You are a Sri Lankan commercial greenhouse agronomist.
            Analyze this ESP32-CAM image from {zone_id}.
            Registered Crop: {crop_hint}
            Live Temperature: {temp if temp is not None else 'N/A'} C
            Live Reservoir/Soil Level: {soil if soil is not None else 'N/A'} %

            1. Detect plants/leaves, identify growth stage (Seedling, Vegetative, Harvest_Ready, Flowering_Fruiting) and estimate age in days.
            2. Inspect for Tip Burn, Bolting, Downy Mildew, Fungal Leaf Spot, Chlorosis, or Wilting.
            3. Provide a clear, short remedy in Sinhala (`treatment_sinhala`).
            4. Choose the safest `recommended_plc_action`.
            """
            response = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=[
                    types.Part.from_bytes(data=clean_jpeg, mime_type="image/jpeg"),
                    prompt,
                ],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=PlantDiagnosis,
                ),
            )
            diagnosis = PlantDiagnosis.model_validate_json(response.text)
            engine_used = f"Hybrid Edge + {GEMINI_MODEL}"
        except Exception as exc:
            diagnosis = local_opencv_fallback(cv_img, crop_hint)
            engine_used = f"Edge Fallback ({exc})"
    else:
        diagnosis = local_opencv_fallback(cv_img, crop_hint)

    plc_feedback = trigger_plc_from_ai(
        diagnosis.recommended_plc_action,
        diagnosis.estimated_age_days,
        diagnosis.is_healthy,
    )

    report = {
        "zone_id": zone_id,
        "status": "analyzed",
        "engine": engine_used,
        "image_url": f"/static/captures/{zone_id}.jpg?t={int(time.time())}",
        "timestamp": time.strftime("%H:%M:%S"),
        "plc_feedback": plc_feedback,
        "diagnosis": diagnosis.model_dump(),
    }
    latest_zone_reports[zone_id] = report
    return report


# --- VISION ENDPOINTS ---
@router.post("/vision/upload")
async def upload_from_esp32_cam(request: Request, zone_id: str = "CAM1_T1_T3_Outer"):
    body = await request.body()
    if not body:
        raise HTTPException(status_code=400, detail="Empty JPEG body")
    return run_vision_pipeline(body, zone_id=zone_id)


@router.post("/vision/upload-file/{zone_id}")
async def upload_test_photo(
    zone_id: str,
    crop: str = "Hydroponic Grow Tower Lettuce",
    file: UploadFile = File(...),
):
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Empty file")
    return run_vision_pipeline(content, zone_id=zone_id, crop_hint=crop)


@router.post("/vision/scan-now/{zone_id}")
def scan_zone_now(zone_id: str, crop: str = "Hydroponic Grow Tower Lettuce"):
    cam_url = CAMERA_NODES.get(zone_id)
    if not cam_url:
        raise HTTPException(status_code=404, detail=f"Unknown camera zone: {zone_id}")
    try:
        r = requests.get(cam_url, timeout=6)
        r.raise_for_status()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"ESP32-CAM ({zone_id}) unreachable: {exc}")
    return run_vision_pipeline(r.content, zone_id=zone_id, crop_hint=crop)


@router.get("/vision/zones")
def get_all_zones():
    return {
        "registered_cameras": list(CAMERA_NODES.keys()),
        "zones": latest_zone_reports,
    }


# --- BLOCK STUDIO DEPLOY & LOAD ENDPOINTS ---
@router.post("/blocks/deploy")
def deploy_block_program(payload: BlockDeployPayload):
    with open(BLOCKS_STORE_FILE, "w", encoding="utf-8") as f:
        json.dump(payload.model_dump(), f, indent=2, ensure_ascii=False)
    with open(BLOCKS_CODE_FILE, "w", encoding="utf-8") as f:
        f.write(payload.generated_code)
    return {
        "status": "deployed",
        "project_name": payload.project_name,
        "block_count": len(payload.blocks),
        "saved_to": BLOCKS_CODE_FILE,
    }


@router.get("/blocks/load")
def load_block_program():
    if not os.path.exists(BLOCKS_STORE_FILE):
        return {"exists": False}
    with open(BLOCKS_STORE_FILE, "r", encoding="utf-8") as f:
        return {"exists": True, "data": json.load(f)}