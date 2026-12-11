import asyncio
from datetime import datetime
from typing import List, Literal
import requests
from fastapi import APIRouter
from pydantic import BaseModel
from vision_routes import CAMERA_NODES, log_task, run_vision_pipeline

scheduler_router = APIRouter(prefix="/api/v1/vision", tags=["Vision Scheduler"])

scanner_state = {
    "mode": "SCHEDULED", "schedule_times": ["08:30", "16:30"],
    "realtime_interval_sec": 20, "crop_hint": "Greenhouse Crop",
    "last_scheduled_run": None, "is_scanning": False, "last_scan_time": None,
}

class ModeUpdateRequest(BaseModel):
    mode: Literal["SCHEDULED", "REALTIME", "OFF"]
    schedule_times: List[str] = ["08:30", "16:30"]
    realtime_interval_sec: int = 20
    crop_hint: str = "Greenhouse Crop"

def _scan_all_sync():
    scanner_state["is_scanning"] = True
    n = 0
    try:
        for z, url in CAMERA_NODES.items():
            try:
                res = requests.get(url, timeout=5); res.raise_for_status()
                run_vision_pipeline(res.content, zone_id=z, crop_hint=scanner_state["crop_hint"]); n += 1
            except Exception:
                pass
        scanner_state["last_scan_time"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        log_task(f"Auto Vision ({scanner_state['mode']}): {n}/{len(CAMERA_NODES)} cams", "VISION", "Completed" if n else "Offline")
    finally:
        scanner_state["is_scanning"] = False

async def vision_background_loop():
    while True:
        m = scanner_state["mode"]
        if m == "REALTIME":
            if not scanner_state["is_scanning"]: await asyncio.to_thread(_scan_all_sync)
            await asyncio.sleep(max(10, scanner_state["realtime_interval_sec"]))
        elif m == "SCHEDULED":
            now = datetime.now()
            slot = now.strftime("%Y-%m-%d %H:%M")
            if now.strftime("%H:%M") in scanner_state["schedule_times"] and scanner_state["last_scheduled_run"] != slot and not scanner_state["is_scanning"]:
                scanner_state["last_scheduled_run"] = slot
                await asyncio.to_thread(_scan_all_sync)
            await asyncio.sleep(5)
        else:
            await asyncio.sleep(3)

@scheduler_router.get("/mode")
def get_mode(): return scanner_state

@scheduler_router.post("/mode")
def set_mode(req: ModeUpdateRequest):
    scanner_state.update(mode=req.mode, schedule_times=req.schedule_times, realtime_interval_sec=max(10, req.realtime_interval_sec), crop_hint=req.crop_hint)
    return {"status": "updated", "config": scanner_state}