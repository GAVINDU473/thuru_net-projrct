# ThuruNet V2.4 — PLC network gateway

Base: `36a10a7f87bc4469a7d7bef72e317d317ed0819c` on `feature/thur-net-v2.3`.
Developer: H. M. G. K. Samarakoon. This update is AI-assisted; review and understand the implementation before assessment.

## Implemented
- Single-process, serialized Modbus TCP application gateway: heartbeat (priority 0), coil/servo (1), telemetry (2). FIFO within each priority; in-flight operations are not preempted. Pending jobs expire before dispatch after five seconds; an already dispatched request must finish or time out. Queue bounded to 16 pending jobs. Use one Uvicorn worker only.
- Internal TN24 envelope: magic (4 bytes), big-endian payload length (2), CRC32 (4), JSON sequence/operation/priority. This is internal queue metadata, **not** a custom on-wire Modbus frame or cryptographic protection. Modbus TCP remains the wire protocol.
- Primary-first endpoint routing. Optional secondary must reach the same PLC, configured with a matching nonzero 16-bit device ID (input register 4). Both endpoints must be configured server-side; no arbitrary browser-supplied target. Primary failure before a write may use the backup; uncertain writes are never automatically replayed. Application response does not prove physical actuator movement.
- Transaction latency, last acknowledgement age, queue depth, successes/failures and successful endpoint switches. Recent application transaction logs persisted in SQLite (last 1,000 per assigned greenhouse). In-memory counters reset on backend restart. Not a packet capture or ICMP RTT.
- Authenticated, greenhouse-owner-scoped network status API and dashboard.
- Existing firmware output lease (approximately 30 seconds) and output-disable defaults retained. This is fail-safe shutdown, not autonomous offline crop control.

## Install and offline verification
1. Stop backend/frontend with Ctrl+C. Back up the actual database, including any SQLite sidecars if present. Review `git status` (clean working tree) and `git log -1 --oneline`.
2. Apply the V2.4 patch with `git apply --check` followed by `git apply`. Existing `.env` and database are untouched. Review `git diff`.
3. From repository root run `.venv\Scripts\python.exe -m unittest discover -s tests -v`. Tests use mocked PLC clients, not network traffic.
4. Restart `START_WINDOWS.bat`; open Network Centre after signing in. While live hardware is disabled, status must say disabled/unassigned, with no fake readings.

## Commissioning (only low-voltage, outputs disabled)
- Use an isolated LAN. Do not expose Modbus port 502 to the internet. Never commit actual credentials. The primary route is `PLC_IP` and greenhouse PLC IP must match it. Set `LIVE_GREENHOUSE_ID` and `LIVE_HARDWARE=true` for only your own test greenhouse. Keep `ENABLE_FAN=false`, `ENABLE_SERVO=false`, `AUTO_PROFILE_APPROVED=false` and firmware `OUTPUTS_COMMISSIONED=false`. Reserved pump/fertigation/AUX remain disabled.
- Primary-only mode: leave `PLC_BACKUP_IP` blank and `PLC_DEVICE_ID=0`; existing firmware can still read the first four registers.
- Optional endpoint fallback: in the new firmware set `PLC_DEVICE_ID` to a unique nonzero number (1–65535) for this PLC, compile and upload, and set that same value in `.env`. Configure a verified secondary IP for the **same physical PLC** and reachable network. Restart backend. Do not point at a different PLC. Device ID is a commissioning check, not authentication. If a route is absent, leave backup blank.
- From Windows PowerShell, `Test-NetConnection <actual PLC IP> -Port 502` checks TCP reachability only. Confirm actual Modbus readings and network logs in the portal. Test both routes before disconnecting the primary and observing fallback/failback. Record elapsed time and output states. Do not test live mains loads.
- A second Wi-Fi/hotspot path requires the PC/server to reach both networks. Actual Ethernet/Wi-Fi failover requires compatible Ethernet hardware (e.g. W5500) plus firmware/network integration; current PCB/firmware not verified for this. No switch-level DSCP/QoS, OpenFlow/SDN controller, Modbus RTU gateway or autonomous offline control is implemented in this patch.

## Evidence
Run the included unit tests. The test client is simulated; do not claim live failover, Ethernet, packet-level QoS or physical output testing from these results. Firmware build, full frontend build, real Modbus/TCP and end-to-end hardware tests remain to be performed on your computer.
