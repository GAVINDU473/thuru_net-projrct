# ThuruNet • ICT Expo 5.0

This is an extension of the existing ThuruNet research edition. The original workspace and original firmware remain available in the repository. The Windows launcher runs only on loopback. It keeps PLC outputs, external cameras and cloud sync disabled. Opening the Expo tab in another installation does not stop its background automation.

## Windows demo

1. Extract the entire ZIP to a new folder. Use Python 3.12 x64 with the Windows py launcher. Run SETUP_RESEARCH.bat once with internet access. Then run START_RESEARCH.bat and visit http://127.0.0.1:8767. For a Git checkout, run BUILD_RESEARCH.bat with Node 24 before setup. Use one instance at a time.
2. The same Windows profile reuses the previous research database. Back up before changing versions with BACKUP_RESEARCH.bat. The database is separate from the original developer workspace. See RESEARCH_RELEASE.md for storage, recovery and optional Gemini audio.
3. Sign in or register. Create or select a greenhouse, e.g. Strawberry. Select ICT Expo by the greenhouse selector. Full workspace returns to the original dashboards. The Expo canvas is transient and has no relay write endpoint.
4. Try the Sinhala or English pair example, then Replace device blocks. This replaces the preview for that device only. Speak can use the browser or, with the optional audio service, a clip reviewed before upload. Browser recognition may use a network service. Confirm the words and units yourself. Do not use private speech.
5. Test the pair at 31, 27 and 24 °C. Expect ON, HOLD and OFF. HOLD is a symbolic no-change action. Drop AND onto a comparison to nest another condition. Switch it to Digital LDR for a binary light input. The lux and digital values are independent. Drag a sensor onto the canvas to add a rule, or click it. Use Keep left/right to unwrap logic. Change THEN and ELSE as needed.
6. To show conflict detection, reset to the profile and add a second temperature rule with the same comparison and an opposite action. The compiler blocks export and reports a conflicting example. Remove that block. Export the JSON, reset, then load it again. The format supports nested AND/OR/NOT comparisons with IF/THEN/ELSE per rule, ten rules and forty condition nodes. It does not flash the controller or install background rules.
7. Show the Modbus topology and operation trace. Demo trace is synthetic. Read gateway requires an assigned gateway and reports a snapshot. On the local release use Import field trace for a real recording. The Digital Twin panel is an independent scenario model. Use its crop estimate when available. Record simulation and physical results separately.

## Firmware and read-only field capture

The separate PlatformIO project is firmware/ExpoNode. Build with pio run -d firmware/ExpoNode. The example assumes ESP32 DevKit, W5500, DS18B20 on GPIO4, digital LDR on 34, and I2C SSD1306 at 0x3c. It follows the provisional board review pin map. Verify the physical pin map, supply, polarity and interlocks independently before commissioning. No firmware is automatically uploaded. Do not use this academic prototype for mains loads, unattended control or safety functions.

Copy src/site.example.h to src/site.h only in your private worktree. Assign unique addresses, a nonzero PLC ID, the isolated bench Wi-Fi network and the correct LDR polarity. Keep secrets out of Git and ZIPs. Default Wi-Fi credentials are blank. Fan and shade outputs are disabled by default. The optional bench outputs assume active-high fan logic and a servo with a verified pulse range. Leave them disabled until the isolated low-voltage bench is checked. A software heartbeat cannot replace a physical disconnect.

The Ethernet and Wi-Fi listeners share state on port 502. The controller probes the preferred address first and verifies input register 4 before using the backup. No switch or access point is programmed by this application. Only use a private isolated lab network. A Modbus ID is not authentication. The firmware rejects unsupported writes. IR0 is signed tenths of a degree, IR1 digital light, IR2 unused, IR3 sensor mask, IR4 identity. Coil 0 is the fan and holding register 0 requests shade angle. HR3 is a changing heartbeat. After 30 seconds without a change, or loss of both links, commands clear. A read-only test never renews this lease.

For field evidence, on your own dual-homed bench use the actual two private IPv4 addresses of the same commissioned node. From PowerShell in the extracted folder run the following, replacing both placeholders and the ID.

    $env:TN_ENABLE_DSCP = "true"
    .\.research-env\Scripts\python.exe deploy\observe.py --ethernet <LAN_IP> --wifi <WIFI_IP> --identity 3153 --count 60

Only telemetry reads are issued. Sampling waits one second after each transaction, so use elapsed time in field.csv. Keep the printed folder under your home directory. trace.json contains the last 30 endpoint roles and events for import. The DSCP values are requested on IPv4 sockets (heartbeat 32, actuator 24, telemetry 8). Readback may be unavailable or changed by the OS. Socket readback is not proof of delivery priority. TN24 framing is internal to the queue. The device wire protocol is Modbus TCP.

## Physical evidence checklist

| Evidence to collect | Expected observation | Status |
|---|---|---|
| Acrylic open-frame unit and labelled components | Photo and wiring review | Pending |
| Probe and reference instrument at multiple temperatures | Record offsets and missing readings | Pending |
| Dark and illuminated LDR, OLED photos | Digital state agrees with display | Pending |
| Both links available, LAN removed, both absent, LAN restored | A, B, missing, A in field.csv | Pending |
| Interface-level traffic evidence | Compare requested vs observed priority and latency | Pending |
| Supervised DC fan, shade position and lease expiry | Record actual response and return state | Pending |
| Consent-based multilingual trials | Export WER/CER and compare against typed intent outcomes | Pending |
| Held-out crop sessions | Report forecast and simulation errors on real readings | Pending |

## Scope and validation

Tri-modal entry, compiled rules and conflict checks run in the web client with a scoped backend text parser. The testbench is dry and excludes pump and fertilizer actions. The original agriculture modules remain in Full workspace. The app uses React/Vite, FastAPI, SQLite and the separate existing cloud pilot. This differs from the preliminary Next.js/.NET/MySQL stack. The application gateway supports endpoint routing and socket marking. Full switch-level SDN, an MQTT bridge and a WebSocket data plane are not claimed.

Verification used Linux, Chromium, a temporary SQLite database, host-compiled C++ register tests, a TCP loopback test with PyModbus, and ESP32 cross-compilation. No live hardware results are implied. The local setup is not a public hosting package.
