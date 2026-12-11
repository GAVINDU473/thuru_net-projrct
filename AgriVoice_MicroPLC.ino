#include <WiFi.h>
#include <ModbusIP_ESP8266.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <ESP32Servo.h>

// --- 1. ඔබේ Wi-Fi / Phone Hotspot විස්තර මෙහි දාන්න (2.4GHz පමණයි) ---
const char* PRIMARY_SSID = "YOUR_WIFI_NAME";
const char* PRIMARY_PASS = "YOUR_WIFI_PASSWORD";
const char* BACKUP_SSID  = "YOUR_HOTSPOT_NAME";
const char* BACKUP_PASS  = "YOUR_HOTSPOT_PASS";

// --- 2. REV 1.0 ZERO-CONFLICT PINOUT (30-Pin ESP32) ---
#define ONE_WIRE_BUS   4    // X0_TEMP: DS18B20 උෂ්ණත්ව සෙන්සරය (4.7k pull-up)
#define LDR_PIN        34   // AI0_LDR: ආලෝක සෙන්සරය (ADC1)
#define WATER_PIN      35   // AI1_WTR: ජල / තෙතමන සෙන්සරය (ADC1)
#define AUX_SWITCH_PIN 14   // X1_AUX: Float / ආරක්ෂක ස්විචය
#define SYS_LED_PIN    2    // SYS_LED: ESP32 On-board නිල් LED එක (Heartbeat)

#define FAN_RELAY_PIN  26   // Y0_FAN: Cooling Fan රිලේ එක
#define PUMP_RELAY_PIN 33   // Y1_PUMP: Water Pump රිලේ එක
#define FERT_RELAY_PIN 32   // Y2_FERT: පොහොර පොම්ප රිලේ එක
#define AUX_RELAY_PIN  25   // Y3_AUX: Grow Light / අමතර රිලේ එක
#define SERVO_PIN      27   // SERVO: Shade Net Servo (0 - 90 අංශක)

// ඔබ පාවිච්චි කරන Relay Module එක LOW දුන්නම ON වෙන එකක් නම් මෙය true කරන්න.
// අපේ PCB එකේ (PC817 + ULN2003A) නම් මෙය false ලෙස තබන්න (Active HIGH).
const bool RELAY_ACTIVE_LOW = false;

// --- 3. MODBUS TCP REGISTERS ---
const int COIL_FAN   = 0;
const int COIL_PUMP  = 1;
const int COIL_FERT  = 2;
const int COIL_AUX   = 3;

const int HREG_SHADE     = 0;  // 0-90 deg
const int HREG_AI_AGE    = 1;  // Vision AI crop age
const int HREG_AI_HEALTH = 2;  // 0 = Healthy, 1 = Alert

const int IREG_TEMP    = 0;    // Temp x 10 (-999 = සම්බන්ධ නැත)
const int IREG_LIGHT   = 1;    // Lux (-1 = සම්බන්ධ නැත)
const int IREG_WATER   = 2;    // % (-1 = සම්බන්ධ නැත)
const int IREG_HW_MASK = 3;    // සම්බන්ධිත Hardware Bitmask

ModbusIP mb;
OneWire oneWire(ONE_WIRE_BUS);
DallasTemperature sensors(&oneWire);
Adafruit_SSD1306 display(128, 64, &Wire, -1);
Servo shadeServo;

bool oledReady = false;
unsigned long lastScan = 0;

void writeRelayPin(int pin, bool on) {
  if (RELAY_ACTIVE_LOW) {
    digitalWrite(pin, on ? LOW : HIGH);
  } else {
    digitalWrite(pin, on ? HIGH : LOW);
  }
}

// හිස් Analog පින් එකක Floating Noise සහ ඇත්ත සෙන්සරයක් වෙන්කර හඳුනාගැනීම
bool readStableAnalog(int pin, int &avgOut) {
  long sum = 0;
  int minV = 4095, maxV = 0;
  for (int i = 0; i < 12; i++) {
    int v = analogRead(pin);
    sum += v;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
    delay(3);
  }
  avgOut = sum / 12;
  // සෙන්සරයක් ගහලා නැත්නම් 0 ළඟ, 4095 ළඟ, හෝ අධිකව දෝලනය (spread > 350) වේ
  if (avgOut <= 25 || avgOut >= 4070) return false;
  if ((maxV - minV) > 350) return false;
  return true;
}

void connectNetwork() {
  WiFi.mode(WIFI_STA);
  Serial.printf("\n[WiFi] Connecting to %s", PRIMARY_SSID);
  WiFi.begin(PRIMARY_SSID, PRIMARY_PASS);

  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 8000) {
    delay(300);
    Serial.print(".");
  }

  if (WiFi.status() != WL_CONNECTED) {
    Serial.printf("\n[WiFi] Switching to backup %s", BACKUP_SSID);
    WiFi.disconnect();
    WiFi.begin(BACKUP_SSID, BACKUP_PASS);
    t0 = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - t0 < 8000) {
      delay(300);
      Serial.print(".");
    }
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n========================================");
    Serial.println(" AgriVoice Micro-PLC Connected!");
    Serial.print(" Dashboard PLC IP: ");
    Serial.println(WiFi.localIP());
    Serial.println(" Modbus TCP Port : 502");
    Serial.println("========================================");
  } else {
    Serial.println("\n[WiFi] Connection failed — retrying in loop...");
  }
}

void updateOLED(float tempC, int lux, int waterPct, int shadeDeg) {
  if (!oledReady) return;
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 0);
  display.println("AgriVoice PLC Rev1.0");
  display.print("IP: ");
  display.println(WiFi.localIP());
  display.print("T:");
  display.print(tempC > -50 ? String(tempC, 1) + "C" : "N/C");
  display.print(" W:");
  display.println(waterPct >= 0 ? String(waterPct) + "%" : "N/C");
  display.print("L:");
  display.print(lux >= 0 ? String(lux) : "N/C");
  display.print(" Shd:");
  display.println(String(shadeDeg) + "d");
  display.display();
}

void setup() {
  Serial.begin(115200);
  delay(300);

  pinMode(FAN_RELAY_PIN, OUTPUT);
  pinMode(PUMP_RELAY_PIN, OUTPUT);
  pinMode(FERT_RELAY_PIN, OUTPUT);
  pinMode(AUX_RELAY_PIN, OUTPUT);
  pinMode(SYS_LED_PIN, OUTPUT);
  pinMode(AUX_SWITCH_PIN, INPUT_PULLUP);

  writeRelayPin(FAN_RELAY_PIN, false);
  writeRelayPin(PUMP_RELAY_PIN, false);
  writeRelayPin(FERT_RELAY_PIN, false);
  writeRelayPin(AUX_RELAY_PIN, false);

  shadeServo.attach(SERVO_PIN);
  shadeServo.write(0);
  sensors.begin();

  oledReady = display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  connectNetwork();

  mb.server(502);
  mb.addCoil(COIL_FAN);
  mb.addCoil(COIL_PUMP);
  mb.addCoil(COIL_FERT);
  mb.addCoil(COIL_AUX);

  mb.addHreg(HREG_SHADE, 0);
  mb.addHreg(HREG_AI_AGE, 0);
  mb.addHreg(HREG_AI_HEALTH, 0);

  mb.addIreg(IREG_TEMP, -999);
  mb.addIreg(IREG_LIGHT, -1);
  mb.addIreg(IREG_WATER, -1);
  mb.addIreg(IREG_HW_MASK, 0);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) connectNetwork();
  mb.task();

  // Dashboard එකෙන් එවන Relay & Servo විධාන සැබෑ පින් වලට යොදවීම
  writeRelayPin(FAN_RELAY_PIN,  mb.Coil(COIL_FAN));
  writeRelayPin(PUMP_RELAY_PIN, mb.Coil(COIL_PUMP));
  writeRelayPin(FERT_RELAY_PIN, mb.Coil(COIL_FERT));
  writeRelayPin(AUX_RELAY_PIN,  mb.Coil(COIL_AUX));

  int shadeAngle = constrain(mb.Hreg(HREG_SHADE), 0, 90);
  shadeServo.write(shadeAngle);

  if (millis() - lastScan > 1500) {
    lastScan = millis();
    digitalWrite(SYS_LED_PIN, !digitalRead(SYS_LED_PIN));

    uint16_t mask = 0;

    // Bit 0: DS18B20 Temperature Probe
    sensors.requestTemperatures();
    float tempC = sensors.getTempCByIndex(0);
    if (tempC != DEVICE_DISCONNECTED_C && tempC > -50 && tempC < 120) {
      mask |= (1 << 0);
      mb.Ireg(IREG_TEMP, (int)(tempC * 10));
    } else {
      mb.Ireg(IREG_TEMP, -999);
    }

    // Bit 1: LDR Light Sensor
    int rawLight = 0;
    int luxVal = -1;
    if (readStableAnalog(LDR_PIN, rawLight)) {
      mask |= (1 << 1);
      luxVal = map(rawLight, 0, 4095, 0, 60000);
      mb.Ireg(IREG_LIGHT, luxVal);
    } else {
      mb.Ireg(IREG_LIGHT, -1);
    }

    // Bit 2: Water Level / Soil Moisture Sensor
    int rawWater = 0;
    int waterPct = -1;
    if (readStableAnalog(WATER_PIN, rawWater)) {
      mask |= (1 << 2);
      waterPct = constrain(map(rawWater, 3600, 1200, 0, 100), 0, 100);
      mb.Ireg(IREG_WATER, waterPct);
    } else {
      mb.Ireg(IREG_WATER, -1);
    }

    // Bit 3: Aux Float / Safety Switch
    if (digitalRead(AUX_SWITCH_PIN) == LOW) {
      mask |= (1 << 3);
    }

    // Bit 4-8: Relays 4 + Servo Ready
    mask |= (1 << 4) | (1 << 5) | (1 << 6) | (1 << 7) | (1 << 8);
    mb.Ireg(IREG_HW_MASK, mask);

    updateOLED(tempC, luxVal, waterPct, shadeAngle);
  }
}