#pragma once
// Horizontal, two independent, small-angle pendulums. Offline experiments only.
// Distances in m, angles in radians, time in seconds unless explicitly named.
#include <cmath>
#include <cstdint>
#include "../landing/review.hpp"

namespace branch {
using lmreview::Frame;
constexpr double step=.05, g=9.80665, pi=3.141592653589793, decel=.80;
constexpr int N=76, MAX=2+3*50;
struct Point {double x,y;};
inline Point operator+(Point a,Point b){return {a.x+b.x,a.y+b.y};}
inline Point operator-(Point a,Point b){return {a.x-b.x,a.y-b.y};}
inline Point operator*(Point a,double b){return {a.x*b,a.y*b};}
inline double sq(Point a){return a.x*a.x+a.y*a.y;}
inline double norm(Point a){return std::sqrt(sq(a));}
inline double maxd(double a,double b){return a>b?a:b;}
inline double absd(double a){return a<0?-a:a;}
struct Prefix {Frame f[3];};
struct Limits {double rail,load,length;};
struct State {int row,n,half; double length;Point q,v[2],rate[2];};
enum Reason {OK=0, HISTORY, ALARM, UNKNOWN, ANGLES, STILL, REPEAT, UNSTABLE, MODEL, ROOM, INVALID};
inline bool valid(Limits a){
    return a.rail>=0&&a.rail<=3&&a.load>=0&&a.load<=4&&a.length>=1&&a.length<=5;
}
inline int estimate(const Prefix& p,double L,State &s){
    const auto& a=p.f[0];const auto& b=p.f[1];const auto& c=p.f[2];
    if(!(L>=1&&L<=5))return INVALID;
    for(int i=0;i<3;i++){
        const auto& f=p.f[i];
        if(!lmreview::valid(f)||f.run!=c.run)return HISTORY;
        if(i&&(f.row<=p.f[i-1].row||f.time-p.f[i-1].time<50||f.time-p.f[i-1].time>500))return HISTORY;
    }
    for(auto& f:p.f)if(f.alarm==1)return ALARM;
    for(auto& f:p.f)if(f.alarm<0)return UNKNOWN;
    for(auto& f:p.f)if(!f.angles)return ANGLES;
    Point last{c.x-b.x,c.y-b.y}, prior{b.x-a.x,b.y-a.y};
    if(norm(last)<.5&&norm(prior)<.5)return STILL;
    if(norm(last)<.5||norm(prior)<.5)return REPEAT;
    s={};s.row=c.row;s.q={c.b,c.t};s.length=L;
    double high=0;
    for(int i=0;i<2;i++){
        const auto& f=p.f[1-i];double dt=c.time-f.time;
        s.v[i]=Point{c.x-f.x,c.y-f.y}*(1/dt);
        s.rate[i]=Point{c.b-f.b,c.t-f.t}*(1000/dt);
        high=maxd(high,norm(s.v[i]));
        if(norm(s.q)>.20||norm(s.rate[i])>.65)return MODEL;
    }
    if(high<.025)return STILL;
    if(high>.80)return MODEL;
    if(norm(s.v[0]-s.v[1])>.4*high)return UNSTABLE;
    s.n=int(std::ceil(high/(decel*step)-1e-10));
    s.half=int(pi*std::sqrt(L/g)/step+.5);
    return OK;
}
// Two rectangular braking pulses. A single pulse is the shortest direct ramp.
// 'early' is the share of the speed change in pulse 1, in quarters.
struct Shape {int gap,early;};
inline double portion(Shape s,int n,int i){
    return ((i>=0&&i<n?s.early:0)+(i>=s.gap&&i<s.gap+n?4-s.early:0))/(4.*n);
}
struct Score {Shape shape;double travel,edge,residual,duration;};
struct Bank {int row,count;Score entries[MAX];};
// Measured rope-axis signs need not agree with the chosen trolley convention.
// Each axis has a free response (+/-) and a forced response. The largest absolute
// component is |free|+|forced|. At rest use one consistent sign for q and rate.
struct Eval {
    Point f,r,d{},u{},pos{},vel;
    double L,w,c,h;
    Eval(State s,int j,double length):f(s.q),r(s.rate[j]),vel(s.v[j]),L(length),w(std::sqrt(g/L)),c(std::cos(w*step)),h(std::sin(w*step)){}
    void tick(Point acc){
        pos=pos+vel*step+acc*(.5*step*step);
        vel=vel+acc*step;
        const Point fa=f,da=d,shift=acc*(1/g);
        f=f*c+r*(h/w);r=r*c-fa*(w*h);
        d=(d+shift)*c+u*(h/w)-shift;u=u*c-(da+shift)*(w*h);
    }
    double edge2()const{
        return sq({absd(pos.x+L*d.x)+absd(L*f.x),absd(pos.y+L*d.y)+absd(L*f.y)});
    }
    double energy2()const{
        const double ax=f.x*d.x+r.x*u.x/(w*w),ay=f.y*d.y+r.y*u.y/(w*w);
        return L*L*(sq(f)+sq(d)+(sq(r)+sq(u))/(w*w)+2*(absd(ax)+absd(ay)));
    }
};
inline Score assess(const State& s,Shape sh){
    int end=sh.gap+s.n;
    double travel=0,edge=0,peak=0;
    for(int j=0;j<2;j++)for(int k=-1;k<=1;k++){
        Eval m(s,j,s.length*(1+k*.1));
        edge=maxd(edge,m.edge2());
        // Fixed one-period hold from the final measurement to first dispatch.
        for(int i=-1;i<end;i++){
            m.tick(s.v[j]*(-portion(sh,s.n,i)/step));
            edge=maxd(edge,m.edge2());
        }
        const double residual=std::sqrt(m.energy2()),distance=norm(m.pos);
        peak=maxd(peak,residual);travel=maxd(travel,distance);
        edge=maxd(edge,(distance+residual)*(distance+residual));
    }
    return {sh,travel,std::sqrt(edge),peak,(1+end)*step};
}
inline bool dominates(Score a,Score b){
    return a.travel<=b.travel&&a.edge<=b.edge&&a.residual<=b.residual&&a.duration<=b.duration;
}
inline void propose(const State& s,Bank& b){
    b.row=s.row;b.count=2;
    b.entries[0]=assess(s,{0,4}); b.entries[1]=assess(s,{s.half,2});
    for(int t=1;t<=50;t++)for(int e=1;e<=3;e++){
        if(e==2&&t==s.half)continue;
        auto p=assess(s,{t,e});
        bool worse=false;
        for(int i=0;i<b.count;i++)if(dominates(b.entries[i],p)){worse=true;break;}
        if(worse)continue;
        int n=2;
        for(int i=2;i<b.count;i++)if(!dominates(p,b.entries[i]))b.entries[n++]=b.entries[i];
        b.entries[n]=p;b.count=n+1;
    }
}
inline bool close(double a,double b){return absd(a-b)<1e-10;}
inline bool verify(const State& s,const Bank& b,Bank& out){
    if(b.row!=s.row||b.count<2||b.count>MAX)return false;
    out.row=s.row;out.count=0;
    for(int i=0;i<b.count;i++){
        auto p=b.entries[i];auto sh=p.shape;
        if(i==0?(sh.gap!=0||sh.early!=4):i==1?(sh.gap!=s.half||sh.early!=2):
           (sh.gap<1||sh.gap>50||sh.early<1||sh.early>3))return false;
        if(sh.gap+s.n>=N)return false;
        auto q=assess(s,sh);
        if(!close(q.travel,p.travel)||!close(q.edge,p.edge)||!close(q.residual,p.residual)||!close(q.duration,p.duration))return false;
        out.entries[i]=q;
    }
    out.count=b.count;return true;
}
constexpr double margin=.010; // both budgets reserve 10 mm in this experiment
inline bool fits(Score p,Limits a){
    return p.travel+margin<=a.rail+1e-10&&p.edge+margin<=a.load+1e-10;
}
inline int choose(const Bank& b,Limits a){
    if(!valid(a))return -1;
    int pick=-1;
    for(int i=0;i<b.count;i++){
        auto p=b.entries[i];if(!fits(p,a))continue;
        // Minimize worst terminal amplitude bound. Within 0.5 mm, finish sooner.
        if(pick<0||p.residual<b.entries[pick].residual-1e-10||
           (close(p.residual,b.entries[pick].residual)&&p.duration<b.entries[pick].duration))pick=i;
    }
    if(pick<0)return -1;
    const double ceiling=b.entries[pick].residual+.0005;
    for(int i=0;i<b.count;i++){
        auto p=b.entries[i];if(fits(p,a)&&p.residual<=ceiling&&p.duration<b.entries[pick].duration)pick=i;
    }
    return pick;
}
} // namespace branch
