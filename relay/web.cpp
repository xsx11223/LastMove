#include "relay.hpp"
using namespace relay;
static Window w;
static double buf[64];
extern "C" double* values(){return buf;}
extern "C" void feed(int i,int row,int run,double time,double x,double y,double z,double b,double t,int alarm,int angles){
    if(i>=0&&i<4)w.f[i]={row,run,time,x,y,z,b,t,alarm,angles};
}
static void put(int i,Score p,int n){
    buf[i]=p.travel;buf[i+1]=p.edge;buf[i+2]=p.residual;buf[i+3]=p.duration;
    buf[i+4]=p.shape.gap;buf[i+5]=p.shape.early;buf[i+6]=n;
}
extern "C" int solve(double rail,double radius,double length,double accel,int fixed){
    Limits l{rail,radius,length};
    for(auto&x:buf)x=0;
    if(!valid(l)||!(accel>=0&&accel<=2)){buf[0]=INVALID;return NO_CACHE;}
    State a{},cur{};auto window=prefix(w,0);
    int code=estimate(window,length,a);
    if(code){buf[0]=code;return NO_CACHE;}
    auto t=plan(a,l,1,1);
    auto p=primary(a,t);
    if(!fits(p,l)){buf[0]=ROOM;return NO_CACHE;}
    auto g=waitTest(window,a,l,accel);
    buf[1]=g.horizon;buf[2]=g.latest;buf[3]=g.veto;buf[4]=g.need;
    buf[5]=speed(a);put(12,p,a.n);
    code=estimate(prefix(w,1),length,cur);
    if(code){buf[0]=code;return relay::UNKNOWN;}
    auto r=transfer(a,t,cur,l,fixed?moved(w):0);
    buf[0]=r.code;buf[6]=speed(cur);buf[7]=r.used;buf[8]=r.oldFits;buf[9]=r.checks;
    buf[10]=moved(w);buf[11]=(w.f[3].time-w.f[2].time)*.001;
    put(19,r.stale,a.n);put(26,r.chosen,cur.n);put(33,r.direct,cur.n);
    return r.action;
}
