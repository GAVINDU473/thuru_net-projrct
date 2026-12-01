import React, { useEffect, useMemo, useState } from "react";

const API_BASE = "http://127.0.0.1:8000";

const CATEGORIES = [
  { id: "basic", name: "Basic", color: "#ec4899", badge: "▶" },
  { id: "sensors", name: "Sensors", color: "#2563eb", badge: "◎" },
  { id: "relays", name: "Relays", color: "#84cc16", badge: "⚡" },
  { id: "vision", name: "AI Vision", color: "#06b6d4", badge: "◉" },
  { id: "servo", name: "Shade Servo", color: "#f97316", badge: "◷" },
  { id: "display", name: "TFT Display", color: "#a3b919", badge: "▤" },
  { id: "logic", name: "Logic", color: "#8b5cf6", badge: "⑂" },
  { id: "modbus", name: "Modbus & Log", color: "#0d9488", badge: "⇄" },
];

const BLOCK_TEMPLATES = {
  basic: [
    {
      type: "sleep",
      color: "#ec4899",
      prefix: "plc.wait(",
      suffix: "sec )",
      fields: [{ key: "seconds", type: "number", default: "15" }],
    },
    {
      type: "comment",
      color: "#db2777",
      prefix: "# Note:",
      suffix: "",
      fields: [{ key: "text", type: "text", default: "Grow Tower Lettuce Cycle" }],
    },
  ],
  sensors: [
    {
      type: "if_temp",
      color: "#2563eb",
      prefix: "if sensor.temp_ds18b20() >",
      suffix: "°C : fan_y0(ON)",
      fields: [{ key: "limit", type: "number", default: "28" }],
    },
    {
      type: "if_light",
      color: "#1d4ed8",
      prefix: "if sensor.light_ldr() >",
      suffix: "lx : shade.close(90)",
      fields: [{ key: "lux", type: "number", default: "45000" }],
    },
    {
      type: "if_water",
      color: "#0284c7",
      prefix: "if sensor.water_level() <",
      suffix: "% : pump_y1(OFF)",
      fields: [{ key: "level", type: "number", default: "20" }],
    },
  ],
  relays: [
    {
      type: "relay_set",
      color: "#65a30d",
      prefix: "plc.relay(",
      suffix: ")",
      fields: [
        {
          key: "channel",
          type: "select",
          options: ["Y0_FAN", "Y1_WATER", "Y2_FERT", "Y3_LIGHT"],
          default: "Y0_FAN",
        },
        { key: "state", type: "select", options: ["ON", "OFF"], default: "ON" },
      ],
    },
    {
      type: "pump_cycle",
      color: "#16a34a",
      prefix: "tower.water_cycle(on=",
      suffix: "min)",
      fields: [
        { key: "onMin", type: "number", default: "15" },
        { key: "offMin", type: "number", default: "15" },
      ],
    },
  ],
  vision: [
    {
      type: "vision_scan",
      color: "#0891b2",
      prefix: "vision.scan_camera(",
      suffix: ")",
      fields: [
        {
          key: "zone",
          type: "select",
          options: ["ALL_6_CAMS", "CAM1_T1_T3_Outer", "CAM2_T2_T4_Outer", "CAM5_Center_Top"],
          default: "ALL_6_CAMS",
        },
      ],
    },
    {
      type: "vision_disease_rule",
      color: "#0e7490",
      prefix: "if vision.disease ==",
      suffix: "→ trigger",
      fields: [
        {
          key: "disease",
          type: "select",
          options: ["Tip_Burn", "Bolting", "Fungal_Spot", "Chlorosis"],
          default: "Tip_Burn",
        },
        {
          key: "action",
          type: "select",
          options: ["Y0_FAN_ON", "SHADE_CLOSE", "Y2_FERT_ON", "ALERT_ONLY"],
          default: "Y0_FAN_ON",
        },
      ],
    },
    {
      type: "vision_harvest",
      color: "#06b6d4",
      prefix: "if vision.age_days >=",
      suffix: "→ alert('Harvest Ready')",
      fields: [{ key: "days", type: "number", default: "35" }],
    },
  ],
  servo: [
    {
      type: "servo_angle",
      color: "#ea580c",
      prefix: "servo.shade_net(",
      suffix: "deg )",
      fields: [{ key: "angle", type: "select", options: ["0", "45", "90"], default: "90" }],
    },
  ],
  display: [
    {
      type: "tft_scroll",
      color: "#a3b919",
      prefix: "tft.show_status(",
      suffix: ")",
      fields: [{ key: "msg", type: "text", default: "AgriVoice Ready" }],
    },
    {
      type: "tft_metric",
      color: "#93a916",
      prefix: "tft.display_metric(",
      suffix: ")",
      fields: [
        {
          key: "metric",
          type: "select",
          options: ["TEMP_C", "LIGHT_LX", "WATER_LVL", "CROP_AGE"],
          default: "TEMP_C",
        },
      ],
    },
  ],
  logic: [
    {
      type: "alert_sinhala",
      color: "#7c3aed",
      prefix: "dashboard.notify(",
      suffix: ")",
      fields: [{ key: "msg", type: "text", default: "වාතාශ්‍රය වැඩි කරන ලදී" }],
    },
  ],
  modbus: [
    {
      type: "modbus_coil",
      color: "#0d9488",
      prefix: "modbus.write_coil(addr=",
      suffix: ")",
      fields: [
        { key: "addr", type: "select", options: ["0", "1", "2", "3"], default: "0" },
        { key: "val", type: "select", options: ["True", "False"], default: "True" },
      ],
    },
    {
      type: "db_log",
      color: "#0f766e",
      prefix: "db.log_event(",
      suffix: ")",
      fields: [{ key: "tag", type: "text", default: "AUTO_CYCLE_OK" }],
    },
  ],
};

const INITIAL_BLOCKS = [
  {
    id: "blk_1",
    type: "tft_scroll",
    color: "#a3b919",
    values: { msg: "AgriVoice GrowTower" },
  },
  {
    id: "blk_2",
    type: "if_temp",
    color: "#2563eb",
    values: { limit: "28" },
  },
  {
    id: "blk_3",
    type: "vision_scan",
    color: "#0891b2",
    values: { zone: "ALL_6_CAMS" },
  },
  {
    id: "blk_4",
    type: "vision_disease_rule",
    color: "#0e7490",
    values: { disease: "Tip_Burn", action: "Y0_FAN_ON" },
  },
  {
    id: "blk_5",
    type: "servo_angle",
    color: "#ea580c",
    values: { angle: "90" },
  },
];

function findTemplate(type) {
  for (const list of Object.values(BLOCK_TEMPLATES)) {
    const found = list.find((t) => t.type === type);
    if (found) return found;
  }
  return null;
}

function generatePythonCode(blocks) {
  const lines = [
    "# Start AgriVoice Micro-PLC code here",
    "from agrivoice_plc import plc, sensor, vision, servo, tft, modbus, db",
    "",
  ];

  blocks.forEach((b) => {
    const v = b.values || {};
    switch (b.type) {
      case "sleep":
        lines.push(`plc.wait(${v.seconds || 15})`);
        break;
      case "comment":
        lines.push(`# ${v.text || ""}`);
        break;
      case "if_temp":
        lines.push(`if sensor.temp_ds18b20() > ${v.limit || 28}:`);
        lines.push(`    plc.relay("Y0_FAN", "ON")`);
        break;
      case "if_light":
        lines.push(`if sensor.light_ldr() > ${v.lux || 45000}:`);
        lines.push(`    servo.shade_net(90)`);
        break;
      case "if_water":
        lines.push(`if sensor.water_level() < ${v.level || 20}:`);
        lines.push(`    plc.relay("Y1_WATER", "OFF")  # Dry-run protection`);
        break;
      case "relay_set":
        lines.push(`plc.relay("${v.channel || "Y0_FAN"}", "${v.state || "ON"}")`);
        break;
      case "pump_cycle":
        lines.push(`tower.water_cycle(on_min=${v.onMin || 15}, off_min=${v.offMin || 15})`);
        break;
      case "vision_scan":
        lines.push(`vision.scan_camera("${v.zone || "ALL_6_CAMS"}")`);
        break;
      case "vision_disease_rule":
        lines.push(`if vision.disease == "${v.disease || "Tip_Burn"}":`);
        lines.push(`    plc.trigger("${v.action || "Y0_FAN_ON"}")`);
        break;
      case "vision_harvest":
        lines.push(`if vision.age_days >= ${v.days || 35}:`);
        lines.push(`    tft.show_status("HARVEST READY!")`);
        break;
      case "servo_angle":
        lines.push(`servo.shade_net(${v.angle || 90})`);
        break;
      case "tft_scroll":
        lines.push(`tft.show_status("${v.msg || ""}")`);
        break;
      case "tft_metric":
        lines.push(`tft.display_metric("${v.metric || "TEMP_C"}")`);
        break;
      case "alert_sinhala":
        lines.push(`dashboard.notify("${v.msg || ""}")`);
        break;
      case "modbus_coil":
        lines.push(`modbus.write_coil(addr=${v.addr || 0}, value=${v.val || "True"})`);
        break;
      case "db_log":
        lines.push(`db.log_event("${v.tag || "EVENT"}")`);
        break;
      default:
        break;
    }
  });

  return lines.join("\n");
}

export default function BlockCodingIDE() {
  const [projectName, setProjectName] = useState("agrivoice_flow");
  const [activeCategory, setActiveCategory] = useState("display");
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [blocks, setBlocks] = useState(INITIAL_BLOCKS);
  const [rightTab, setRightTab] = useState("code");
  const [zoom, setZoom] = useState(1);
  const [dragIndex, setDragIndex] = useState(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [plcConnected, setPlcConnected] = useState(false);

  const [simTemp, setSimTemp] = useState(30);
  const [simLight, setSimLight] = useState(48000);
  const [simWater, setSimWater] = useState(65);
  const [simAge, setSimAge] = useState(28);
  const [simDisease, setSimDisease] = useState("Tip_Burn");
  const [simOutput, setSimOutput] = useState({
    relays: { Y0_FAN: false, Y1_WATER: false, Y2_FERT: false, Y3_LIGHT: false },
    servo: 0,
    tftText: "AgriVoice Idle",
    logs: [],
  });

  useEffect(() => {
    fetch(`${API_BASE}/api/v1/blocks/load`)
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (res?.exists && Array.isArray(res.data?.blocks) && res.data.blocks.length > 0) {
          setProjectName(res.data.project_name || "agrivoice_flow");
          setBlocks(res.data.blocks);
        }
      })
      .catch(() => {});
  }, []);

  const generatedCode = useMemo(() => generatePythonCode(blocks), [blocks]);
  const codeLines = useMemo(() => generatedCode.split("\n"), [generatedCode]);

  const addBlock = (tpl) => {
    const values = {};
    tpl.fields.forEach((f) => {
      values[f.key] = f.default;
    });
    setBlocks((prev) => [
      ...prev,
      {
        id: `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: tpl.type,
        color: tpl.color,
        values,
      },
    ]);
  };

  const updateField = (id, key, value) => {
    setBlocks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, values: { ...b.values, [key]: value } } : b))
    );
  };

  const removeBlock = (id) => {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
  };

  const moveBlock = (index, dir) => {
    const target = index + dir;
    if (target < 0 || target >= blocks.length) return;
    const copy = [...blocks];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setBlocks(copy);
  };

  const handleDrop = (targetIndex) => {
    if (dragIndex === null || dragIndex === targetIndex) return;
    const copy = [...blocks];
    const [moved] = copy.splice(dragIndex, 1);
    copy.splice(targetIndex, 0, moved);
    setBlocks(copy);
    setDragIndex(null);
  };

  const handleSaveToBackend = async () => {
    setStatusMsg("Saving to AgriVoice Backend...");
    try {
      const res = await fetch(`${API_BASE}/api/v1/blocks/deploy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project_name: projectName,
          blocks,
          generated_code: generatedCode,
        }),
      });
      if (!res.ok) throw new Error("Backend not reachable");
      setStatusMsg("Saved & Deployed to PLC Backend!");
      setPlcConnected(true);
    } catch {
      localStorage.setItem("agrivoice_blocks", JSON.stringify({ projectName, blocks }));
      setStatusMsg("Saved locally (Start FastAPI to sync with PLC)");
    }
    setTimeout(() => setStatusMsg(""), 3500);
  };

  const handleDownloadPy = () => {
    const blob = new Blob([generatedCode], { type: "text/x-python" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName || "agrivoice_flow"}.py`;
    a.click();
    URL.revokeObjectURL(url);
    handleSaveToBackend();
  };

  const runSimulation = () => {
    const relays = { Y0_FAN: false, Y1_WATER: false, Y2_FERT: false, Y3_LIGHT: false };
    let servo = 0;
    let tftText = "AgriVoice Ready";
    const logs = [`▶ Running "${projectName}" (${blocks.length} blocks)...`];

    blocks.forEach((b) => {
      const v = b.values || {};
      if (b.type === "if_temp" && simTemp > Number(v.limit || 28)) {
        relays.Y0_FAN = true;
        logs.push(`✓ Temp ${simTemp}°C > ${v.limit}°C → Relay Y0 (Fan) ON`);
      } else if (b.type === "if_light" && simLight > Number(v.lux || 45000)) {
        servo = 90;
        logs.push(`✓ Light ${simLight} lx > ${v.lux} lx → Shade Net Closed (90°)`);
      } else if (b.type === "if_water" && simWater < Number(v.level || 20)) {
        relays.Y1_WATER = false;
        logs.push(`⚠ Water ${simWater}% < ${v.level}% → Pump Y1 OFF (Safety)`);
      } else if (b.type === "relay_set") {
        relays[v.channel] = v.state === "ON";
        logs.push(`⚡ Set ${v.channel} = ${v.state}`);
      } else if (b.type === "pump_cycle") {
        relays.Y1_WATER = true;
        logs.push(`💧 Grow Tower Cycle: ${v.onMin}m ON / ${v.offMin}m OFF`);
      } else if (b.type === "vision_scan") {
        logs.push(`📷 Scanned ${v.zone} → AI sees: ${simDisease} (Day ${simAge})`);
      } else if (b.type === "vision_disease_rule" && simDisease === v.disease) {
        if (v.action === "Y0_FAN_ON") relays.Y0_FAN = true;
        if (v.action === "Y2_FERT_ON") relays.Y2_FERT = true;
        if (v.action === "SHADE_CLOSE") servo = 90;
        logs.push(`🧬 AI Disease "${simDisease}" matched → Executed ${v.action}`);
      } else if (b.type === "vision_harvest" && simAge >= Number(v.days || 35)) {
        tftText = "HARVEST READY!";
        logs.push(`🥬 Age Day ${simAge} >= ${v.days} → Harvest Ready Alert!`);
      } else if (b.type === "servo_angle") {
        servo = Number(v.angle || 0);
        logs.push(`⛱ Shade Net Servo moved to ${servo}°`);
      } else if (b.type === "tft_scroll") {
        tftText = v.msg || "AgriVoice";
        logs.push(`🖥 TFT Display: "${tftText}"`);
      } else if (b.type === "alert_sinhala") {
        logs.push(`🔔 Alert: ${v.msg}`);
      } else if (b.type === "modbus_coil") {
        const map = ["Y0_FAN", "Y1_WATER", "Y2_FERT", "Y3_LIGHT"];
        const ch = map[Number(v.addr || 0)];
        if (ch) relays[ch] = v.val === "True";
        logs.push(`⇄ Modbus Coil ${v.addr} ← ${v.val}`);
      }
    });

    setSimOutput({ relays, servo, tftText, logs });
  };

  return (
    <div className="flex flex-col h-[calc(100vh-52px)] bg-white text-slate-800 select-none overflow-hidden">
      <div className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setDrawerOpen((v) => !v)}
            className="p-2 rounded-lg hover:bg-slate-100 text-slate-600"
            title="Toggle Block Palette"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          <div className="flex items-center gap-2 bg-slate-100 border border-slate-200 rounded-lg px-3 py-1.5">
            <span className="w-6 h-4 rounded-full bg-emerald-500 flex items-center justify-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-white" />
              <span className="w-1.5 h-1.5 rounded-full bg-white" />
            </span>
            <input
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="bg-transparent text-sm font-semibold text-slate-700 focus:outline-none w-36"
            />
          </div>

          {statusMsg && (
            <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
              {statusMsg}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleSaveToBackend}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-sm font-medium text-slate-700 transition"
          >
            <span>💾</span> Save
          </button>
          <button
            onClick={() => {
              setPlcConnected((v) => !v);
              setStatusMsg(
                plcConnected
                  ? "Disconnected from PLC"
                  : "Connected to ESP32 Micro-PLC (Modbus :502)"
              );
              setTimeout(() => setStatusMsg(""), 2500);
            }}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-sm font-medium transition ${
              plcConnected
                ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                : "bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700"
            }`}
          >
            <span>🔌</span> {plcConnected ? "PLC Connected" : "Connect"}
          </button>
          <button
            onClick={handleDownloadPy}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 text-sm font-semibold text-white shadow-sm transition"
          >
            <span>⬇</span> Download
          </button>
        </div>
      </div>

      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div className="w-48 bg-white border-r border-slate-200 overflow-y-auto py-2 shrink-0">
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id && drawerOpen;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  setActiveCategory(cat.id);
                  setDrawerOpen(true);
                }}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-left text-sm transition ${
                  active
                    ? "bg-slate-100 font-semibold text-slate-900 border-r-4"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
                style={{ borderColor: active ? cat.color : "transparent" }}
              >
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-sm"
                  style={{ backgroundColor: cat.color }}
                >
                  {cat.badge}
                </span>
                <span className="truncate">{cat.name}</span>
              </button>
            );
          })}
        </div>

        {drawerOpen && (
          <div className="w-64 bg-slate-50 border-r border-slate-200 p-3 overflow-y-auto shrink-0 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {CATEGORIES.find((c) => c.id === activeCategory)?.name} Blocks
              </span>
              <button
                onClick={() => setDrawerOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-xs px-1"
              >
                ✕
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Click any block to snap it onto the workspace:
            </p>
            <div className="space-y-2.5">
              {(BLOCK_TEMPLATES[activeCategory] || []).map((tpl) => (
                <button
                  key={tpl.type}
                  onClick={() => addBlock(tpl)}
                  className="w-full text-left px-3 py-2.5 rounded-lg text-white text-xs font-semibold shadow-sm hover:brightness-110 active:scale-[0.98] transition relative"
                  style={{ backgroundColor: tpl.color }}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span>{tpl.prefix}</span>
                    {tpl.fields.map((f) => (
                      <span
                        key={f.key}
                        className="px-2 py-0.5 rounded-full bg-white text-slate-800 text-[11px] font-bold"
                      >
                        {f.default}
                      </span>
                    ))}
                    {tpl.suffix && <span>{tpl.suffix}</span>}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 bg-[#e5e7eb] relative overflow-auto p-8">
          <div
            className="inline-flex flex-col items-start transition-transform origin-top-left"
            style={{ transform: `scale(${zoom})` }}
          >
            <div className="relative bg-[#f5a600] text-white font-bold text-sm px-5 py-3 rounded-t-3xl rounded-br-lg shadow-md border-b-2 border-[#d48f00] min-w-[230px]">
              # Start code here
              <div className="absolute left-6 -bottom-2 w-7 h-2.5 bg-[#f5a600] rounded-b-md z-10" />
            </div>

            {blocks.map((block, index) => {
              const tpl = findTemplate(block.type);
              if (!tpl) return null;

              return (
                <div
                  key={block.id}
                  draggable
                  onDragStart={() => setDragIndex(index)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDrop(index)}
                  className="group relative mt-[1px] flex items-center gap-2 px-4 py-2.5 rounded-lg text-white text-sm font-semibold shadow-md cursor-grab active:cursor-grabbing border-b-2 border-black/20"
                  style={{ backgroundColor: block.color }}
                >
                  <div className="absolute left-6 -top-1 w-7 h-2 bg-black/10 rounded-b-md pointer-events-none" />
                  <div
                    className="absolute left-6 -bottom-2 w-7 h-2.5 rounded-b-md z-10 pointer-events-none"
                    style={{ backgroundColor: block.color }}
                  />

                  <span className="whitespace-nowrap">{tpl.prefix}</span>

                  {tpl.fields.map((f) => (
                    <span key={f.key} className="inline-flex items-center">
                      {f.type === "select" ? (
                        <select
                          value={block.values[f.key] ?? f.default}
                          onChange={(e) => updateField(block.id, f.key, e.target.value)}
                          className="bg-white text-slate-800 font-bold text-xs px-2.5 py-1 rounded-full focus:outline-none shadow-inner"
                        >
                          {f.options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={f.type}
                          value={block.values[f.key] ?? f.default}
                          onChange={(e) => updateField(block.id, f.key, e.target.value)}
                          className="bg-white text-slate-800 font-bold text-xs px-3 py-1 rounded-full focus:outline-none shadow-inner"
                          style={{
                            width: `${Math.max(
                              4,
                              String(block.values[f.key] ?? f.default).length + 2
                            )}ch`,
                            minWidth: "46px",
                            maxWidth: "220px",
                          }}
                        />
                      )}
                    </span>
                  ))}

                  {tpl.suffix && <span className="whitespace-nowrap">{tpl.suffix}</span>}

                  <div className="ml-3 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => moveBlock(index, -1)}
                      className="w-5 h-5 rounded bg-black/25 hover:bg-black/40 text-[10px] flex items-center justify-center"
                      title="Move Up"
                    >
                      ▲
                    </button>
                    <button
                      onClick={() => moveBlock(index, 1)}
                      className="w-5 h-5 rounded bg-black/25 hover:bg-black/40 text-[10px] flex items-center justify-center"
                      title="Move Down"
                    >
                      ▼
                    </button>
                    <button
                      onClick={() => removeBlock(block.id)}
                      className="w-5 h-5 rounded bg-red-600/80 hover:bg-red-600 text-[11px] flex items-center justify-center"
                      title="Delete Block"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}

            {blocks.length === 0 && (
              <div className="mt-4 px-4 py-3 rounded-lg border-2 border-dashed border-slate-400 text-slate-500 text-xs">
                වම් පස ඇති Category එකකින් Block එකක් තෝරා මෙතැනට එකතු කරන්න.
              </div>
            )}
          </div>

          <div className="fixed bottom-6 right-[420px] flex flex-col gap-2 z-20">
            <button
              onClick={() => setZoom(1)}
              className="w-9 h-9 rounded-full bg-white/90 hover:bg-white shadow border border-slate-300 text-slate-600 font-bold text-sm"
              title="Reset Zoom"
            >
              =
            </button>
            <button
              onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
              className="w-9 h-9 rounded-full bg-white/90 hover:bg-white shadow border border-slate-300 text-slate-600 font-bold text-sm"
              title="Zoom In"
            >
              +
            </button>
            <button
              onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(2))))}
              className="w-9 h-9 rounded-full bg-white/90 hover:bg-white shadow border border-slate-300 text-slate-600 font-bold text-sm"
              title="Zoom Out"
            >
              −
            </button>
          </div>
        </div>

        <div className="w-[390px] bg-white border-l border-slate-200 flex flex-col shrink-0">
          <div className="h-12 px-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-1">
              <button
                onClick={() => setRightTab("code")}
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition ${
                  rightTab === "code"
                    ? "bg-slate-100 text-slate-900"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Code
              </button>
              <button
                onClick={() => setRightTab("simulator")}
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition ${
                  rightTab === "simulator"
                    ? "bg-slate-100 text-slate-900"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Simulator
              </button>
            </div>

            {rightTab === "code" && (
              <button
                onClick={() => {
                  navigator.clipboard.writeText(generatedCode);
                  setStatusMsg("Python code copied!");
                  setTimeout(() => setStatusMsg(""), 2000);
                }}
                className="text-xs px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium"
              >
                Copy
              </button>
            )}
          </div>

          {rightTab === "code" ? (
            <div className="flex-1 bg-[#21272e] text-slate-100 font-mono text-xs overflow-auto p-4 leading-6">
              {codeLines.map((line, i) => {
                const isComment = line.trim().startsWith("#");
                const isIf = line.trim().startsWith("if ") || line.trim().startsWith("from ");
                return (
                  <div key={i} className="flex">
                    <span className="w-8 text-right pr-4 text-slate-500 select-none">
                      {i + 1}
                    </span>
                    <span
                      className={
                        isComment
                          ? "text-slate-400 italic"
                          : isIf
                          ? "text-amber-300"
                          : "text-rose-300"
                      }
                    >
                      {line || " "}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex-1 bg-slate-950 text-slate-100 overflow-y-auto p-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">
                  Virtual Micro-PLC &amp; Grow Tower
                </span>
                <button
                  onClick={runSimulation}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                >
                  ▶ Run Blocks
                </button>
              </div>

              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800 space-y-2.5 text-xs">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-400">DS18B20 Temp</span>
                    <span className="font-bold text-amber-300">{simTemp} °C</span>
                  </div>
                  <input
                    type="range"
                    min="18"
                    max="42"
                    value={simTemp}
                    onChange={(e) => setSimTemp(Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-400">LDR Light</span>
                    <span className="font-bold text-yellow-300">{simLight} lx</span>
                  </div>
                  <input
                    type="range"
                    min="5000"
                    max="60000"
                    step="1000"
                    value={simLight}
                    onChange={(e) => setSimLight(Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-400">Reservoir Water Level</span>
                    <span className="font-bold text-cyan-300">{simWater} %</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={simWater}
                    onChange={(e) => setSimWater(Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="block">
                    <span className="text-[11px] text-slate-400">Sim AI Disease</span>
                    <select
                      value={simDisease}
                      onChange={(e) => setSimDisease(e.target.value)}
                      className="mt-1 w-full bg-slate-950 border border-slate-700 rounded p-1.5 text-xs"
                    >
                      <option value="Healthy">Healthy</option>
                      <option value="Tip_Burn">Tip_Burn</option>
                      <option value="Bolting">Bolting</option>
                      <option value="Fungal_Spot">Fungal_Spot</option>
                      <option value="Chlorosis">Chlorosis</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-400">Sim Crop Age (Days)</span>
                    <input
                      type="number"
                      value={simAge}
                      onChange={(e) => setSimAge(Number(e.target.value))}
                      className="mt-1 w-full bg-slate-950 border border-slate-700 rounded p-1.5 text-xs"
                    />
                  </label>
                </div>
              </div>

              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800 space-y-3">
                <div className="bg-black border-2 border-slate-700 rounded-lg p-3 text-center">
                  <div className="text-[10px] text-emerald-400 uppercase tracking-widest">
                    2.4" TFT Touch Screen
                  </div>
                  <div className="text-sm font-mono font-bold text-white mt-1">
                    {simOutput.tftText}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    Shade Servo: {simOutput.servo}°
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  {Object.entries(simOutput.relays).map(([ch, on]) => (
                    <div
                      key={ch}
                      className={`p-2 rounded-lg border flex items-center justify-between ${
                        on
                          ? "bg-emerald-950/60 border-emerald-500 text-emerald-300"
                          : "bg-slate-950 border-slate-800 text-slate-500"
                      }`}
                    >
                      <span className="font-semibold">{ch}</span>
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          on ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-slate-700"
                        }`}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-black/70 border border-slate-800 rounded-xl p-3 font-mono text-[11px] space-y-1 max-h-40 overflow-y-auto">
                {simOutput.logs.length > 0 ? (
                  simOutput.logs.map((l, idx) => (
                    <div key={idx} className="text-slate-300">
                      {l}
                    </div>
                  ))
                ) : (
                  <div className="text-slate-500">
                    Press "▶ Run Blocks" to test your logic.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}