#pragma once
// Copy to site.h locally. Select an unused MAC/IP and a unique non-zero ID.
constexpr uint16_t NODE_ID=3153;
byte NODE_MAC[]={0x02,0x54,0x4e,0x00,0x31,0x53};
IPAddress LAN_IP(192,168,1,150);
constexpr char WIFI_NAME[]="";
constexpr char WIFI_KEY[]="";
constexpr bool LDR_CONNECTED=false;
constexpr int BRIGHT_LEVEL=HIGH;
constexpr bool ENABLE_BENCH_FAN=false;
constexpr bool ENABLE_BENCH_SHADE=false;
