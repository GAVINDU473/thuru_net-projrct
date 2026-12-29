#include <Arduino.h>
#include <SPI.h>
#include <WiFi.h>
#include <Ethernet.h>
#include <Wire.h>
#include <DallasTemperature.h>
#include <Adafruit_SSD1306.h>
#include "RegisterMap.h"
#if __has_include("site.h")
#include "site.h"
#else
#include "site.example.h"
#endif

// Rev 5.3 review net names. Check the actual board before commissioning.
constexpr int TEMP=4,LDR=34,FAN=26,SHADE=27,CS=15,RST=12;
OneWire wire(TEMP);
DallasTemperature probe(&wire);
Adafruit_SSD1306 screen(128,64,&Wire,-1);
RegisterMap plc;
bool oled=false,ethReady=false,wifiReady=false;
class WiredServer : public EthernetServer {
public:
  WiredServer():EthernetServer(502){}
  void begin(uint16_t port=502) override {if(port==502)EthernetServer::begin();}
};
WiredServer primary;
WiFiServer secondary(502);
uint32_t scanned=0, retry=0;

template<class C> struct Session {
  C client;
  uint8_t q[12];
  size_t used=0;
  uint32_t since=0;
  void close(){client.stop();used=0;}
  template<class S> void poll(S& server,bool online){
    if(!online){if(client)close();return;}
    if(!client||!client.connected()){
      if(client)close();
      client=server.available();used=0;since=millis();
      if(!client)return;
    }
    if(uint32_t(millis()-since)>1500){close();return;}
    while(used<sizeof(q)&&client.available()){
      int x=client.read();if(x<0)break;
      q[used++]=uint8_t(x);
    }
    if(used==sizeof(q)){
      uint8_t r[20];
      int n=plc.handle(q,r,millis());
      if(!n||client.write(r,n)!=size_t(n)){close();return;}
      used=0;since=millis();
    }
  }
};
Session<EthernetClient> lan;
Session<WiFiClient> wlan;

void outputs(){
  if(ENABLE_BENCH_FAN)digitalWrite(FAN,plc.fan?HIGH:LOW);
  if(ENABLE_BENCH_SHADE)ledcWrite(0,map(plc.angle,0,90,3277,6554));
}
void setup(){
  Serial.begin(115200);
  plc.id=NODE_ID;
  plc.fanEnabled=ENABLE_BENCH_FAN;
  plc.shadeEnabled=ENABLE_BENCH_SHADE;
  if(ENABLE_BENCH_FAN){digitalWrite(FAN,LOW);pinMode(FAN,OUTPUT);}
  if(ENABLE_BENCH_SHADE){ledcSetup(0,50,16);ledcAttachPin(SHADE,0);}
  outputs();
  pinMode(LDR,INPUT);
  Wire.begin(21,22);
  oled=screen.begin(SSD1306_SWITCHCAPVCC,0x3c,false,false);
  if(oled){screen.setTextSize(1);screen.setTextColor(SSD1306_WHITE);}
  probe.begin();probe.setWaitForConversion(false);probe.requestTemperatures();
  SPI.begin(18,19,23,CS);
  pinMode(RST,OUTPUT);digitalWrite(RST,LOW);delay(10);digitalWrite(RST,HIGH);delay(200);
  Ethernet.init(CS);Ethernet.begin(NODE_MAC,LAN_IP);
  ethReady=Ethernet.hardwareStatus()==EthernetW5500;
  if(ethReady){primary.begin();Serial.println(Ethernet.localIP());}
  if(WIFI_NAME[0]){
    WiFi.mode(WIFI_STA);WiFi.setAutoReconnect(true);WiFi.begin(WIFI_NAME,WIFI_KEY);
  }
  scanned=millis();
}
void loop(){
  bool wired=ethReady&&Ethernet.linkStatus()==LinkON;
  bool radio=WiFi.status()==WL_CONNECTED;
  if(radio&&!wifiReady){secondary.begin();Serial.println(WiFi.localIP());}
  if(!radio&&wifiReady)secondary.end();
  wifiReady=radio;
  if(!radio&&WIFI_NAME[0]&&uint32_t(millis()-retry)>15000){retry=millis();WiFi.reconnect();}
  plc.tick(millis(),wired||radio);outputs();
  if(ethReady)lan.poll(primary,wired);
  wlan.poll(secondary,radio);
  plc.tick(millis(),wired||radio);outputs();
  if(uint32_t(millis()-scanned)>=1200){
    scanned=millis();
    float temp=probe.getTempCByIndex(0);
    plc.temp=(temp>=-40&&temp<=80)?int16_t(lroundf(temp*10)):-999;
    probe.requestTemperatures();
    plc.light=LDR_CONNECTED?uint16_t(digitalRead(LDR)==BRIGHT_LEVEL):65535;
    if(oled){
      screen.clearDisplay();screen.setCursor(0,0);
      screen.println("ThuruNet | Expo");
      screen.printf("LAN %d   WiFi %d\n",wired,radio);
      if(plc.temp!=-999)screen.printf("Air %.1f C\n",temp);else screen.println("Air --");
      screen.printf("Light %s\n",plc.light==65535?"--":plc.light?"Bright":"Dark");
      screen.printf("Fan %d  Shade %d\n",plc.fan,plc.angle);
      screen.println(plc.armed?"Heartbeat OK":"No heartbeat");
      screen.display();
    }
    Serial.printf("TN24,%lu,%d,%u,%d,%d,%d,%u\n",(unsigned long)scanned,plc.temp,plc.light,wired,radio,plc.fan,plc.angle);
  }
  delay(1);
}
