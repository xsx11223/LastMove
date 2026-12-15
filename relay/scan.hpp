#pragma once
#include "relay.hpp"
#include <cstdio>
namespace relay {
inline bool header(FILE*f){
    double d,x,s,g;
    return fscanf(f,"LMR1 %lf%lf%lf%lf",&d,&x,&s,&g)==4;
}
inline int next(FILE*f,Window&w){
    Frame a{};
    int k=fscanf(f,"%d%d%lf%lf%lf%lf%lf%lf%d%d",&a.row,&a.run,&a.time,&a.x,&a.y,&a.z,&a.b,&a.t,&a.alarm,&a.angles);
    if(k==EOF&&!ferror(f))return 0;
    if(k!=10||!lmreview::valid(a))return -1;
    for(int i=0;i<3;i++)w.f[i]=w.f[i+1];
    w.f[3]=a;return 1;
}
} // namespace relay
