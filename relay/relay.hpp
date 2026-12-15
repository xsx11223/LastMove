#pragma once
#include "../takeover/branch.hpp"
// Replay only. One packet per accepted observation. The receiver owns the limits.
namespace relay {
using namespace branch;
struct Window {Frame f[4];};
inline Prefix prefix(const Window& w,int j){return {{w.f[j],w.f[j+1],w.f[j+2]}};}
inline double speed(const State&s){return maxd(norm(s.v[0]),norm(s.v[1]));}
inline double moved(const Window&w){return .001*norm({w.f[3].x-w.f[2].x,w.f[3].y-w.f[2].y});}
inline Limits remaining(Limits l,double used){
    return {maxd(0,l.rail-used),maxd(0,l.load-used),l.length};
}
// Veto only. Passing this trolley test says nothing about load clearance.
// h comes from the *previous* interval. No future measurement or timestamp.
struct Wait { double horizon, need, latest; bool veto; };
inline Wait waitTest(const Prefix& old,const State& s,Limits l,double accel=.80){
    const double h=(old.f[2].time-old.f[1].time)*.001,v=speed(s);
    auto distance=[&](double t){
        const double u=v+t*accel, ticks=std::ceil(u/(step*decel)-1e-10);
        return v*t+.5*accel*t*t+u*step*(1+.5*ticks);
    };
    double lo=0,hi=1.;
    for(int k=0;k<24;k++){
        double mid=(lo+hi)*.5;
        if(distance(mid)+margin<=l.rail)lo=mid;else hi=mid;
    }
    return {h,distance(h),lo,distance(h)+margin>l.rail+1e-10};
}
// Session tag + sequence + source row + 4 timing primitives. No scores cross IPC.
// Each primitive is one choice of spacing for a split. The final one is the old
// locally feasible optimum under the planning budget, or a zero-gap sentinel.
struct Ticket {uint32_t session,seq; int row, gap[3], primary, share;};
static_assert(sizeof(Ticket)==32,"wire layout");
inline bool validTicket(const Ticket&t,const State&s,uint32_t session,uint32_t seq){
    if(t.session!=session||t.seq!=seq||t.row!=s.row)return false;
    for(int g:t.gap)if(g<1||g>50)return false;
    return (t.primary==0&&t.share==4)||(t.primary>0&&t.primary<=50&&t.share>=1&&t.share<=3);
}
inline Ticket plan(const State&s,Limits l,uint32_t session,uint32_t seq){
    Bank all{};
    all.entries[all.count++]=assess(s,{0,4});
    all.entries[all.count++]=assess(s,{s.half,2});
    Ticket t{session,seq,s.row,{0,0,0},0,4};
    double best[]={1e30,1e30,1e30};
    for(int j=1;j<=50;j++)for(int e=1;e<=3;e++){
        auto q=(e==2&&j==s.half)?all.entries[1]:assess(s,{j,e});
        if(!(e==2&&j==s.half))all.entries[all.count++]=q;
        if(q.residual<best[e-1]){best[e-1]=q.residual;t.gap[e-1]=j;}
    }
    int pick=choose(all,l);
    if(pick>=0){auto h=all.entries[pick].shape;t.primary=h.gap;t.share=h.early;}
    return t;
}
enum Action { ADAPT=0, DIRECT=1, ESCALATE=2, UNKNOWN=3, NO_CACHE=4 };
struct Result {
    int action=UNKNOWN,code=0,checks=0;
    double used=0;
    Score stale{},direct{},chosen{};
    bool oldFits=false;
};
inline bool same(const Shape&a,const Shape&b){return a.gap==b.gap&&a.early==b.early;}
inline Score primary(const State&s,const Ticket&t){return assess(s,{t.primary,t.share});}
inline Result transfer(const State&prev,const Ticket&t,const State&cur,Limits l,double used){
    Result r{};r.used=used;
    Limits room=remaining(l,used);
    State aged=cur;aged.n=prev.n;
    r.stale=primary(aged,t);
    r.oldFits=fits(r.stale,room);
    for(int i=0;i<aged.n+t.primary;i++)
        if(speed(cur)*portion({t.primary,t.share},aged.n,i)>step*decel+1e-10)r.oldFits=false;
    Bank shortList{};
    auto add=[&](int gap,int share){
        if(gap<=0)return;
        for(int i=1;i<shortList.count;i++)if(same(shortList.entries[i].shape,{gap,share}))return;
        shortList.entries[shortList.count++]=assess(cur,{gap,share});
    };
    r.direct=assess(cur,{0,4});shortList.entries[shortList.count++]=r.direct;
    // Integral of the normalized speed ramps, including the initial 50 ms hold.
    // A small fixed number of checks on the executor. New pulse width uses the
    // current speed. Truncate the delay to remaining travel before sway checks.
    const double spare=(room.rail-margin)/(speed(cur)*step)-1-cur.n*.5;
    for(int e=1;e<=3;e++){
        int last=int(maxd(0,spare)*4/(4-e)+1e-9);
        int g=t.gap[e-1]<last?t.gap[e-1]:last;
        add(g,e);add(g/2,e);add(g/4,e);
        if(t.share==e)add(t.primary<last?t.primary:last,e);
    }
    r.checks=shortList.count+1;
    int best=choose(shortList,room);
    if(best<0){
        // Explicit model of a separate drive brake. Keep violations visible.
        r.action=ESCALATE;r.chosen=r.direct;r.code=ROOM;
    }else{
        r.action=best?ADAPT:DIRECT;r.chosen=shortList.entries[best];
    }
    return r;
}
inline Result run(const Window&w,Limits l,bool fixed){
    Result r{}; State a{},b{};
    if(!valid(l)){r.code=INVALID;return r;}
    r.code=estimate(prefix(w,0),l.length,a);
    if(r.code){r.action=NO_CACHE;return r;}
    Ticket t=plan(a,l,1,1);
    if(!fits(primary(a,t),l)){r.code=ROOM;r.action=NO_CACHE;return r;}
    r.code=estimate(prefix(w,1),l.length,b);
    if(r.code)return r;
    return transfer(a,t,b,l,fixed?moved(w):0);
}
} // namespace relay
