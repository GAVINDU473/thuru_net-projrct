#pragma once
#include <stdint.h>
#include <string.h>

// Both transports use the same state. The only accepted writes are a
// heartbeat, coil 0 and shade 0..90. No pump/fertilizer registers exist.
struct RegisterMap {
  uint16_t id=0, light=65535, lease=0, angle=0;
  int16_t temp=-999;
  bool fan=false, armed=false, fanEnabled=false, shadeEnabled=false;
  uint32_t last=0;
  void tick(uint32_t now, bool connected){
    if(!connected || uint32_t(now-last)>=30000u){
      armed=false;fan=false;angle=0;
    }
  }
  static uint16_t get(const uint8_t* p){return (uint16_t(p[0])<<8)|p[1];}
  static void put(uint8_t* p,uint16_t n){p[0]=n>>8;p[1]=n&255;}
  // Only fixed 12-byte Modbus/TCP requests. Output buffer capacity >= 19.
  int handle(const uint8_t* q,uint8_t* r,uint32_t now){
    if(get(q+2)!=0||get(q+4)!=6)return 0;
    tick(now,true);
    memcpy(r,q,12);
    uint8_t f=q[7];
    uint16_t a=get(q+8),v=get(q+10);
    auto err=[&](int e){put(r+4,3);r[7]=f|128;r[8]=e;return 9;};
    if(f==4||f==3||f==1){
      const int n=f==4?5:4;
      if(v==0||a>=n||v>n-a)return err(2);
      uint16_t mask=(temp!=-999?1:0)|(light<=1?2:0)|(fanEnabled?16:0);
      uint16_t ir[]={uint16_t(temp),light,65535,mask,id};
      uint16_t hr[]={angle,0,0,lease};
      if(f==1){put(r+4,4);r[8]=1;r[9]=(a==0&&fan)?1:0;return 10;}
      put(r+4,3+2*v);r[8]=2*v;
      for(int i=0;i<v;i++)put(r+9+i*2,(f==4?ir:hr)[a+i]);
      return 9+2*v;
    }
    if(f==6&&a==3){
      if(!v)return err(3);
      if(v!=lease){lease=v;last=now;armed=true;}
    }else if(f==5&&a==0){
      if(v!=0&&v!=0xff00)return err(3);
      if(!fanEnabled||(!armed&&v))return err(4);
      fan=v!=0;
    }else if(f==6&&a==0){
      if(v>90)return err(3);
      if(!shadeEnabled||!armed)return err(4);
      angle=v;
    }else return err(f==5||f==6?2:1);
    return 12;
  }
};
