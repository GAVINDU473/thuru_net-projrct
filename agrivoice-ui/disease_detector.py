import io
import os
from typing import Any, Dict, List, Literal, Optional

import cv2
import numpy as np
from pydantic import BaseModel

try:
    from google import genai
    from google.genai import types
    GENAI_OK = True
except ImportError:
    GENAI_OK = False

# Optional Local Pre-trained Plant Disease Model (HuggingFace PlantVillage 38-Class CNN)
LOCAL_HF_PIPELINE = None
try:
    from PIL import Image
    from transformers import pipeline as hf_pipeline
    HF_AVAILABLE = True
except ImportError:
    HF_AVAILABLE = False

HF_MODEL_ID = os.getenv(
    "LOCAL_DISEASE_MODEL",
    "linkanjarad/mobilenet_v2_1.0_224-plant-disease-identification",
)


class FertilizerAdjustment(BaseModel):
    adjustment_needed: bool = False
    alberts_multiplier: float = 1.0          # e.g. 0.75 (-25%), 1.15 (+15%), 0.0 (Flush)
    dose_delta_per_day: int = 0              # e.g. -1 or +1 dose/day
    ec_delta_ms: float = 0.0                 # e.g. -0.3 or +0.2 mS/cm
    npk_override: Optional[str] = None       # e.g. "12-12-36" or "FLUSH (Clean Water)"
    supplement_si: str = "අමතර පොහොර වෙනසක් අවශ්‍ය නැත"
    supplement_en: str = "No extra supplement required"
    reason_si: str = "සාමාන්‍ය පොහොර චක්‍රය පවත්වාගෙන යන්න."
    reason_en: str = "Maintain standard fertigation plan."


class UniversalDiseaseResult(BaseModel):
    plant_detected: bool
    crop_name: str
    growth_stage: Literal["Seedling", "Vegetative", "Flowering_Fruiting", "Harvest_Ready", "Unknown"]
    estimated_age_days: int
    is_healthy: bool
    disease_name_en: str
    disease_name_si: str
    category: Literal["Healthy", "Fungal", "Bacterial", "Viral", "Pest", "Nutrient_Deficiency", "Environmental_Stress"]
    confidence_percent: int
    severity_percent: int
    urgency: Literal["NONE", "LOW", "WARNING", "CRITICAL"]
    affected_area_location: Literal["upper_canopy", "mid_canopy", "lower_leaves", "edges_tips", "whole_zone", "none"]
    hotspot_x_pct: int   # 0..100 horizontal coordinate inside zone map
    hotspot_y_pct: int   # 0..100 vertical coordinate inside zone map
    symptoms_si: str
    symptoms_en: str
    action_steps_si: List[str]
    action_steps_en: List[str]
    recommended_plc_action: Literal[
        "NONE", "FAN_ON_REDUCE_HUMIDITY", "WATER_PUMP_ON", "FERTILIZER_CHECK", "SHADE_CLOSE", "ALERT_ONLY"
    ]
    fertilizer_adjustment: FertilizerAdjustment


# Agronomic Knowledge Rules: Maps Disease Category / Keyword -> Fertilizer Adjustment
FERT_RULE_TABLE = {
    "Fungal": FertilizerAdjustment(
        adjustment_needed=True, alberts_multiplier=0.75, dose_delta_per_day=-1, ec_delta_ms=-0.2,
        npk_override="10-15-35 (Low-N / High-K)",
        supplement_si="නයිට්‍රජන් (N) 25% කින් අඩු කර පොටෑසියම් (SOP/MKP) වැඩි කරන්න (දිලීර ප්‍රතිරෝධයට)",
        supplement_en="Reduce Nitrogen by 25%, boost Potassium (K) to harden leaves against fungi",
        reason_si="අධික නයිට්‍රජන් සහ තෙතමනය දිලීර රෝග වේගයෙන් පැතිරවීමට හේතු වේ.",
        reason_en="High Nitrogen produces soft foliage susceptible to fungal spread.",
    ),
    "Bacterial": FertilizerAdjustment(
        adjustment_needed=True, alberts_multiplier=0.70, dose_delta_per_day=-1, ec_delta_ms=-0.3,
        npk_override="10-15-30 + Calcium",
        supplement_si="පොහොර 30% අඩු කර කැල්සියම් නයිට්‍රේට් (සෛල බිත්ති ශක්තිමත් කිරීමට) හා තඹ (Copper) ඉසින්න",
        supplement_en="Cut base feed 30%, supplement Calcium to strengthen cell walls & apply Copper bactericide",
        reason_si="බැක්ටීරියා ආසාදනයේදී අධික පොහොර ලබාදීමෙන් රෝගය වැඩි වේ.",
        reason_en="Excess vegetative feed accelerates bacterial ooze and tissue rot.",
    ),
    "Pest": FertilizerAdjustment(
        adjustment_needed=True, alberts_multiplier=0.85, dose_delta_per_day=0, ec_delta_ms=-0.1,
        npk_override="12-15-30 (Low-N)",
        supplement_si="නයිට්‍රජන් 15% අඩු කර කොහොඹ තෙල් (Neem Oil 5ml/L) ඉසින්න",
        supplement_en="Reduce Nitrogen 15% (discourages sap-sucking pests) & spray Neem Oil 5ml/L",
        reason_si="අධික නයිට්‍රජන් නිසා ළපටි කොළ වැඩි වී කෘමි පළිබෝධ ආකර්ෂණය වැඩි වේ.",
        reason_en="Excess Nitrogen triggers tender shoots that attract aphids, mites, and whiteflies.",
    ),
    "Nutrient_Deficiency": FertilizerAdjustment(
        adjustment_needed=True, alberts_multiplier=1.20, dose_delta_per_day=1, ec_delta_ms=0.25,
        npk_override="20-20-20 + Trace Elements (Ca/Mg/Fe)",
        supplement_si="Albert's ප්‍රමාණය 20% වැඩි කර Epsom Salt (MgSO4 1g/L) + Chelated Iron ලබා දෙන්න",
        supplement_en="Increase Albert's feed by 20% and add Epsom Salt (MgSO4 1g/L) + Chelated Fe/Ca",
        reason_si="පත්‍ර කහවීම / පෝෂණ ඌනතාවය නිවැරදි කිරීමට පෝෂක සාන්ද්‍රණය වැඩි කළ යුතුය.",
        reason_en="Boost macro/micro nutrient delivery to reverse chlorosis and deficiency.",
    ),
    "Environmental_Stress": FertilizerAdjustment(
        adjustment_needed=True, alberts_multiplier=0.60, dose_delta_per_day=0, ec_delta_ms=-0.4,
        npk_override="Diluted 0.8 mS/cm + Seaweed Extract",
        supplement_si="EC මට්ටම අඩු කර (පොහොර 40% අඩු කර) පිරිසිදු ජලය වැඩිපුර ලබා දෙන්න",
        supplement_en="Lower EC (-0.4 mS/cm, cut feed 40%) and increase clean water flushing",
        reason_si="තාප ආතතිය / පත්‍ර අග පිළිස්සීම ඇති විට වැඩි EC නිසා මුල් වලට ජලය උරාගැනීම අඩාල වේ.",
        reason_en="High salt/EC during heat stress causes osmotic shock and leaf tip burn.",
    ),
    "Viral": FertilizerAdjustment(
        adjustment_needed=True, alberts_multiplier=0.80, dose_delta_per_day=0, ec_delta_ms=-0.1,
        npk_override="Balanced + Micronutrients (Zn/K)",
        supplement_si="ආසාදිත පැළ වහාම ඉවත් කර ඉතිරි පැළ වලට පොටෑසියම් සහ ක්ෂුද්‍ර පෝෂක ලබා දෙන්න",
        supplement_en="Quarantine/remove infected plants; give remaining plants Potassium + Zinc immunity boost",
        reason_si="වෛරස් රෝග වලට ප්‍රතිකාර නොමැති බැවින් නිරෝගී පැළ ආරක්ෂා කිරීම වැදගත් වේ.",
        reason_en="Viruses have no chemical cure; isolate vectors and support healthy neighboring plants.",
    ),
}


def _load_local_hf_model():
    global LOCAL_HF_PIPELINE
    if LOCAL_HF_PIPELINE is not None:
        return LOCAL_HF_PIPELINE
    if HF_AVAILABLE and os.getenv("ENABLE_LOCAL_CNN", "false").lower() == "true":
        try:
            LOCAL_HF_PIPELINE = hf_pipeline("image-classification", model=HF_MODEL_ID)
            print(f"[DISEASE_AI] Loaded Local Pre-trained CNN: {HF_MODEL_ID}")
        except Exception as exc:
            print(f"[DISEASE_AI] Local CNN unavailable: {exc}")
    return LOCAL_HF_PIPELINE


def _locate_lesion_hotspot(img) -> tuple[int, int, float, float, float]:
    """OpenCV spectral analysis: returns (hotspot_x%, hotspot_y%, green_ratio, spot_ratio, white_mildew_ratio)."""
    h, w = img.shape[:2]
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    total_px = max(1, h * w)

    green_mask = cv2.inRange(hsv, (30, 30, 30), (92, 255, 255))
    yellow_brown_mask = cv2.inRange(hsv, (8, 45, 35), (29, 255, 255))
    white_mildew_mask = cv2.inRange(hsv, (0, 0, 190), (180, 38, 255))

    # Restrict mildew check to leaf region
    leaf_region = cv2.dilate(green_mask, np.ones((15, 15), np.uint8), iterations=2)
    mildew_on_leaf = cv2.bitwise_and(white_mildew_mask, leaf_region)

    green_ratio = float(np.sum(green_mask > 0)) / total_px
    spot_ratio = float(np.sum(yellow_brown_mask > 0)) / total_px
    mildew_ratio = float(np.sum(mildew_on_leaf > 0)) / total_px

    defect_mask = cv2.bitwise_or(yellow_brown_mask, mildew_on_leaf)
    ys, xs = np.where(defect_mask > 0)
    if len(xs) > 30:
        hx = int(np.clip(round((float(np.mean(xs)) / w) * 100), 10, 90))
        hy = int(np.clip(round((float(np.mean(ys)) / h) * 100), 10, 90))
    else:
        hx, hy = 50, 50

    return hx, hy, green_ratio, spot_ratio, mildew_ratio


def _infer_category_from_label(label: str) -> str:
    l = label.lower()
    if "healthy" in l: return "Healthy"
    if any(k in l for k in ("mildew", "blight", "rust", "scab", "spot", "mold", "rot", "anthracnose", "fung")): return "Fungal"
    if any(k in l for k in ("bacterial", "canker", "wilt")): return "Bacterial"
    if any(k in l for k in ("virus", "mosaic", "curl")): return "Viral"
    if any(k in l for k in ("mite", "aphid", "miner", "thrip", "beetle", "pest")): return "Pest"
    if any(k in l for k in ("chlorosis", "deficien", "nitrogen", "calcium", "iron", "magnesium")): return "Nutrient_Deficiency"
    return "Environmental_Stress"


def _local_cnn_or_opencv_diagnose(cv_img, jpeg_bytes: bytes, crop_hint: str) -> tuple[UniversalDiseaseResult, str]:
    hx, hy, green_r, spot_r, mildew_r = _locate_lesion_hotspot(cv_img)

    # Tier 2: Try Local HuggingFace Pre-trained CNN if enabled
    hf_clf = _load_local_hf_model()
    if hf_clf is not None:
        try:
            pil_img = Image.open(io.BytesIO(jpeg_bytes)).convert("RGB")
            preds = hf_clf(pil_img)
            top = preds[0]
            label = str(top["label"]).replace("___", " — ").replace("_", " ")
            conf = int(round(float(top["score"]) * 100))
            cat = _infer_category_from_label(label)
            healthy = cat == "Healthy"
            sev = 0 if healthy else max(25, min(95, int((spot_r + mildew_r) * 350) + 25))
            fert_adj = FertilizerAdjustment() if healthy else FERT_RULE_TABLE.get(cat, FertilizerAdjustment(adjustment_needed=True))
            return (
                UniversalDiseaseResult(
                    plant_detected=green_r >= 0.03,
                    crop_name=crop_hint,
                    growth_stage="Vegetative" if green_r > 0.15 else "Seedling",
                    estimated_age_days=28 if green_r > 0.15 else 10,
                    is_healthy=healthy,
                    disease_name_en="Healthy Foliage" if healthy else label,
                    disease_name_si="නිරෝගී වගාවකි" if healthy else f"{label} (CNN හඳුනාගැනීම)",
                    category=cat,
                    confidence_percent=conf,
                    severity_percent=sev,
                    urgency="NONE" if healthy else ("CRITICAL" if sev >= 60 else "WARNING"),
                    affected_area_location="none" if healthy else ("upper_canopy" if hy < 40 else ("lower_leaves" if hy > 65 else "mid_canopy")),
                    hotspot_x_pct=hx, hotspot_y_pct=hy,
                    symptoms_si="රෝග ලක්ෂණ නොමැත." if healthy else f"Local CNN මොඩලය මගින් '{label}' ({conf}% විශ්වාසනීයත්වයෙන්) හඳුනාගන්නා ලදී.",
                    symptoms_en="No disease symptoms detected." if healthy else f"Local CNN detected '{label}' ({conf}% confidence).",
                    action_steps_si=["සාමාන්‍ය නඩත්තුව පවත්වාගෙන යන්න."] if healthy else [
                        f"ආසාදිත කලාපය ({label}) වහාම පරීක්ෂා කර හානි වූ පත්‍ර ඉවත් කරන්න.",
                        fert_adj.supplement_si,
                        "හරිතාගාරයේ වාතාශ්‍රය (Cooling Fan) වැඩි කර ආර්ද්‍රතාවය පාලනය කරන්න.",
                    ],
                    action_steps_en=["Maintain routine monitoring."] if healthy else [
                        f"Inspect infected leaves ({label}) and prune affected foliage.",
                        fert_adj.supplement_en,
                        "Increase airflow via Cooling Fan to suppress pathogen spread.",
                    ],
                    recommended_plc_action="NONE" if healthy else ("FAN_ON_REDUCE_HUMIDITY" if cat in ("Fungal", "Bacterial") else "FERTILIZER_CHECK"),
                    fertilizer_adjustment=fert_adj,
                ),
                f"Local Pre-trained CNN ({HF_MODEL_ID.split('/')[-1]})",
            )
        except Exception as exc:
            print(f"[DISEASE_AI] Local CNN inference error: {exc}")

    # Tier 3: Enhanced OpenCV Spectral & Lesion Detector
    if green_r < 0.035:
        return (
            UniversalDiseaseResult(
                plant_detected=False, crop_name=crop_hint, growth_stage="Unknown", estimated_age_days=0,
                is_healthy=True, disease_name_en="No Plant Foliage Detected", disease_name_si="පැළ කොළ හඳුනාගත නොහැක",
                category="Healthy", confidence_percent=70, severity_percent=0, urgency="NONE",
                affected_area_location="none", hotspot_x_pct=50, hotspot_y_pct=50,
                symptoms_si="කැමරා රාමුව තුළ පැළ පැහැදිලිව නොපෙනේ.", symptoms_en="No foliage visible in camera frame.",
                action_steps_si=["කැමරා කෝණය සහ ආලෝකය පරීක්ෂා කරන්න."], action_steps_en=["Adjust camera angle and lighting."],
                recommended_plc_action="NONE", fertilizer_adjustment=FertilizerAdjustment(),
            ),
            "OpenCV Spectral Analyzer",
        )

    stage, age = ("Seedling", 10) if green_r < 0.14 else (("Vegetative", 26) if green_r < 0.35 else ("Harvest_Ready", 45))
    area = "upper_canopy" if hy < 38 else ("lower_leaves" if hy > 65 else "mid_canopy")

    if mildew_r > 0.035:
        sev = min(92, int(mildew_r * 400) + 25)
        adj = FERT_RULE_TABLE["Fungal"]
        return (
            UniversalDiseaseResult(
                plant_detected=True, crop_name=crop_hint, growth_stage=stage, estimated_age_days=age,
                is_healthy=False, disease_name_en="Powdery Mildew / Fungal Patch", disease_name_si="පිටිපුස් රෝගය / දිලීර ආසාදනය",
                category="Fungal", confidence_percent=76, severity_percent=sev, urgency="CRITICAL" if sev >= 55 else "WARNING",
                affected_area_location=area, hotspot_x_pct=hx, hotspot_y_pct=hy,
                symptoms_si="පත්‍ර මත සුදු/අළු පැහැති දිලීර පැල්ලම් හඳුනාගන්නා ලදී.",
                symptoms_en="White/gray powdery fungal patches detected on leaf surface.",
                action_steps_si=["Cooling Fan ON කර ආර්ද්‍රතාවය 65% ට අඩු කරන්න.", "ආසාදිත පත්‍ර ඉවත් කර සල්ෆර් හෝ බේකින් සෝඩා/කොහොඹ ද්‍රාවණයක් ඉසින්න.", adj.supplement_si],
                action_steps_en=["Turn Cooling Fan ON to drop humidity below 65%.", "Prune affected leaves and apply organic Sulfur/Neem fungicide.", adj.supplement_en],
                recommended_plc_action="FAN_ON_REDUCE_HUMIDITY", fertilizer_adjustment=adj,
            ),
            "OpenCV Spectral + Lesion Engine",
        )

    if spot_r > 0.04:
        sev = min(95, int(spot_r * 280) + 20)
        is_severe_blight = spot_r > 0.12
        cat = "Fungal" if is_severe_blight else "Nutrient_Deficiency"
        adj = FERT_RULE_TABLE[cat]
        return (
            UniversalDiseaseResult(
                plant_detected=True, crop_name=crop_hint, growth_stage=stage, estimated_age_days=age,
                is_healthy=False,
                disease_name_en="Leaf Blight / Necrotic Spots" if is_severe_blight else "Leaf Chlorosis / Nutrient Deficiency",
                disease_name_si="පත්‍ර අංගමාරය / දුඹුරු පැල්ලම් රෝගය" if is_severe_blight else "පත්‍ර කහවීම / පෝෂණ ඌනතාවය (N/Mg/Fe)",
                category=cat, confidence_percent=78, severity_percent=sev, urgency="CRITICAL" if sev >= 55 else "WARNING",
                affected_area_location=area, hotspot_x_pct=hx, hotspot_y_pct=hy,
                symptoms_si="පත්‍රවල කහ සහ දුඹුරු පැහැති රෝගී පැල්ලම් හඳුනාගන්නා ලදී.",
                symptoms_en="Yellowing chlorosis or necrotic brown spots detected on foliage.",
                action_steps_si=["පත්‍රවල යටි පැත්ත දිලීර හෝ කෘමීන් සඳහා පරීක්ෂා කරන්න.", adj.supplement_si, "ජලයේ pH (5.8–6.2) සහ EC මට්ටම තහවුරු කරන්න."],
                action_steps_en=["Inspect leaf undersides for pests or fungal spores.", adj.supplement_en, "Verify irrigation solution pH (5.8–6.2) and EC."],
                recommended_plc_action="FAN_ON_REDUCE_HUMIDITY" if is_severe_blight else "FERTILIZER_CHECK",
                fertilizer_adjustment=adj,
            ),
            "OpenCV Spectral + Lesion Engine",
        )

    return (
        UniversalDiseaseResult(
            plant_detected=True, crop_name=crop_hint, growth_stage=stage, estimated_age_days=age,
            is_healthy=True, disease_name_en="Healthy Foliage", disease_name_si="නිරෝගී වගාවකි",
            category="Healthy", confidence_percent=88, severity_percent=0, urgency="NONE",
            affected_area_location="none", hotspot_x_pct=50, hotspot_y_pct=50,
            symptoms_si="කිසිදු ලෙඩ රෝගයක් හෝ පෝෂණ ඌනතාවයක් නොමැත.",
            symptoms_en="Vibrant green canopy; no disease or deficiency indicators.",
            action_steps_si=["දැනට පවතින ජල හා පොහොර චක්‍රය ඒ ආකාරයෙන්ම පවත්වාගෙන යන්න."],
            action_steps_en=["Maintain current optimal climate and fertigation schedule."],
            recommended_plc_action="NONE", fertilizer_adjustment=FertilizerAdjustment(),
        ),
        "OpenCV Spectral Analyzer",
    )


def analyze_plant_disease(
    image_bytes: bytes,
    zone_id: str,
    crop_hint: str = "Greenhouse Crop",
    live_temp: Optional[float] = None,
    live_water: Optional[float] = None,
) -> Dict[str, Any]:
    """Universal 3-Tier Plant Disease & Fertilizer Adjustment Model."""
    img = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return {"ok": False, "error": "Invalid JPEG/PNG image"}

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    if float(np.mean(gray)) < 20.0:
        return {"ok": False, "skipped": True, "error": "Too dark (Nighttime capture skipped)"}

    resized = cv2.resize(img, (640, 480))
    ok, buf = cv2.imencode(".jpg", resized, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    clean_jpeg = buf.tobytes() if ok else image_bytes

    # Tier 1: Gemini Universal Plant Pathology AI (Detects ANY disease, pest, or deficiency on ANY crop)
    api_key = os.getenv("GEMINI_API_KEY", "")
    model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    if GENAI_OK and api_key and not api_key.startswith("YOUR_"):
        try:
            client = genai.Client(api_key=api_key)
            prompt = f"""
            You are an expert commercial greenhouse plant pathologist & agronomist for ThuruNet (Sri Lanka).
            Inspect this greenhouse image from zone '{zone_id}' (Registered Crop: '{crop_hint}').
            Live Sensors -> Temp: {live_temp if live_temp is not None else 'N/C'} C, Moisture: {live_water if live_water is not None else 'N/C'}%.

            Tasks:
            1. Detect ANY plant disease (fungal, bacterial, viral), pest damage (aphids, spider mites, whiteflies, leaf miners, thrips), nutrient deficiency (N, P, K, Ca, Mg, Fe, B), or environmental stress (sunscald, tip burn, overwatering).
            2. Estimate exact location of the most affected spot inside this frame using hotspot_x_pct (0=left..100=right) and hotspot_y_pct (0=top..100=bottom).
            3. Provide exact Sinhala (`disease_name_si`, `symptoms_si`, `action_steps_si`) and English treatment actions.
            4. Calculate exact `fertilizer_adjustment` for this condition:
               - Fungal/Bacterial/Pest: REDUCE Nitrogen (`alberts_multiplier` 0.70–0.85), boost Potassium/Calcium.
               - Nutrient Deficiency: INCREASE feed (`alberts_multiplier` 1.15–1.25) and specify exact supplement (Calcium Nitrate, Epsom Salt MgSO4, Chelated Iron, etc.).
               - Salt/EC Burn or Heat Stress: Dilute/Flush (`alberts_multiplier` 0.0–0.6, negative `ec_delta_ms`).
               - Healthy: `adjustment_needed=false`, `alberts_multiplier=1.0`.
            """
            resp = client.models.generate_content(
                model=model_name,
                contents=[types.Part.from_bytes(data=clean_jpeg, mime_type="image/jpeg"), prompt],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=UniversalDiseaseResult,
                ),
            )
            result = UniversalDiseaseResult.model_validate_json(resp.text)
            return {"ok": True, "engine": f"ThuruNet Universal AI ({model_name})", "result": result.model_dump()}
        except Exception as exc:
            print(f"[DISEASE_AI] Gemini fallback triggered: {exc}")

    # Tier 2 / Tier 3 Fallback
    result, engine = _local_cnn_or_opencv_diagnose(resized, clean_jpeg, crop_hint)
    return {"ok": True, "engine": engine, "result": result.model_dump()}