import asyncio
from datetime import datetime
from typing import Literal, List
import requests
from fastapi import APIRouter
from pydantic import BaseModel
from vision_routes import CAMERA_NODES, run_vision_pipeline

scheduler_router = APIRouter(prefix="/api/v1/vision", tags=["Vision Scheduler"])

# --- SCANNER CONFIGURATION STATE ---
scanner_state = {
    "mode": "SCHEDULED",             # "SCHEDULED" | "REALTIME" | "OFF"
    "schedule_times": ["08:30", "16:30"],  # දවසට දෙසැරයක් (24h format)
    "realtime_interval_sec": 20,     # Real-Time Mode එකේදී තත්පර 20කට වරක්
    "crop_hint": "Hydroponic Grow Tower Lettuce",
    "last_scheduled_run": None,      # එකම විනාඩිය තුළ දෙවරක් Run වීම වැළැක්වීමට
    "is_scanning": False,
    "last_scan_time": None,
}

class ModeUpdateRequest(BaseModel):
    mode: Literal["SCHEDULED", "REALTIME", "OFF"]
    schedule_times: List[str] = ["08:30", "16:30"]
    realtime_interval_sec: int = 20

# සියලුම ESP32-CAM කැමරා පිළිවෙළට Scan කිරීම (Blocking නොවන ලෙස)
def _scan_all_cameras_sync():
    scanner_state["is_scanning"] = True
    try:
        for zone_id, cam_url in CAMERA_NODES.items():
            try:
                res = requests.get(cam_url, timeout=6)
                res.raise_for_status()
                run_vision_pipeline(
                    res.content,
                    zone_id=zone_id,
                    crop_hint=scanner_state["crop_hint"]
                )
            except Exception as e:
                print(f"[SCHEDULER] {zone_id} skipped: {e}")
        scanner_state["last_scan_time"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    finally:
        scanner_state["is_scanning"] = False

# Background Loop එක (FastAPI ආරම්භ වූ විට දිගටම ධාවනය වේ)
async def vision_background_loop():
    while True:
        mode = scanner_state["mode"]

        if mode == "REALTIME":
            if not scanner_state["is_scanning"]:
                await asyncio.to_thread(_scan_all_cameras_sync)
            await asyncio.sleep(max(10, scanner_state["realtime_interval_sec"]))

        elif mode == "SCHEDULED":
            now = datetime.now()
            current_hm = now.strftime("%H:%M")
            slot_key = now.strftime("%Y-%m-%d %H:%M")

            if (
                current_hm in scanner_state["schedule_times"]
                and scanner_state["last_scheduled_run"] != slot_key
                and not scanner_state["is_scanning"]
            ):
                scanner_state["last_scheduled_run"] = slot_key
                print(f"[SCHEDULER] Running scheduled scan at {slot_key}")
                await asyncio.to_thread(_scan_all_cameras_sync)

            await asyncio.sleep(5)  # සෑම තත්පර 5කට වරක් ඔරලෝසුව පරීක්ෂා කරයි

        else:  # mode == "OFF"
            await asyncio.sleep(3)

# --- API ENDPOINTS (DASHBOARD එකෙන් MODE මාරු කිරීමට) ---
@scheduler_router.get("/mode")
def get_scanner_mode():
    return scanner_state

@scheduler_router.post("/mode")
def set_scanner_mode(req: ModeUpdateRequest):
    scanner_state["mode"] = req.mode
    scanner_state["schedule_times"] = req.schedule_times
    scanner_state["realtime_interval_sec"] = max(10, req.realtime_interval_sec)
    return {"status": "updated", "config": scanner_state}