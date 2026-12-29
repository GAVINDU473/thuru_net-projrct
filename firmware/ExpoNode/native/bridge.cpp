// Native register-map tests and binary loopback adapter. No GPIO.
#include "../src/RegisterMap.h"
#include <cassert>
#include <cstdio>
int main(){
  RegisterMap m;
  uint8_t r[20]={};
  uint8_t q[]={0,1,0,0,0,6,1,5,0,0,255,0};
  assert(m.handle(q,r,1)==9 && !m.fan);
  m.fanEnabled=m.shadeEnabled=true;
  assert(m.handle(q,r,2)==9 && !m.fan);
  q[7]=6;q[9]=3;q[10]=0;q[11]=1;
  assert(m.handle(q,r,5)==12 && m.armed);
  assert(m.handle(q,r,100)==12 && m.last==5);
  q[9]=0;q[11]=91;
  assert(m.handle(q,r,101)==9 && !m.angle);
  q[11]=75;
  assert(m.handle(q,r,102)==12 && m.angle==75);
  q[7]=5;q[10]=255;q[11]=0;
  assert(m.handle(q,r,103)==12 && m.fan);
  q[9]=1;
  assert(m.handle(q,r,104)==9);
  m.tick(30005,true);
  assert(!m.armed && !m.fan && !m.angle);
  q[7]=6;q[9]=3;q[10]=0;q[11]=2;
  assert(m.handle(q,r,30006)==12 && m.armed && !m.fan);
  m.tick(30007,false);
  assert(!m.armed);
  q[5]=0;
  assert(m.handle(q,r,30008)==0);
  RegisterMap node;
  node.id=3153;node.temp=287;node.light=1;
  while(fread(q,1,sizeof(q),stdin)==sizeof(q)){
    int n=node.handle(q,r,1);
    fputc(n,stdout);fwrite(r,1,n,stdout);fflush(stdout);
  }
}
