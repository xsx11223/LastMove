#pragma once
#include "qnx.hpp"
namespace guest {
// Isolated simulation process. No device API. The changing reference is a fraction
// of the measured speed. The drive tracks it with a bounded ramp; the pendulum
// evolves over the elapsed guest clock, even when a request is missing.
enum Op {ARM,TRACK,BRAKE,FINISH};
struct Command {int op,index; NS epoch; double fraction; State start;};
struct Feedback {NS stamp;double speed,pos,radius,qx,qy; int latch,index;};
struct VirtualDrive{
    double initial=0,v=0,target=0,x=0,peak=0,L=3;
    Point u{},q{},rate{};
    NS last=0,expires=0;
    int latch=0;
    void init(State s,NS epoch){
        int i=norm(s.v[0])>=norm(s.v[1])?0:1;
        initial=v=target=norm(s.v[i]);u=s.v[i]*(1./v);
        L=s.length;q=s.q;rate=s.rate[i];last=epoch;expires=epoch+75*ms;
        peak=norm({L*std::sin(q.x),L*std::sin(q.y)});
    }
    void advance(NS end){
        require(end>=last&&end-last<5000*ms,"model interval");
        double left=double(end-last)*1e-9;
        while(left>1e-12){
            double h=left<.0025?left:.0025;
            double a=-((v-target)/h<decel?(v-target)/h:decel);
            auto accel=[&](double phi,double direction){return -(g*std::sin(phi)+a*direction*std::cos(phi))/L;};
            Point half{rate.x+h*.5*accel(q.x,u.x),rate.y+h*.5*accel(q.y,u.y)};
            q=q+half*h;
            rate={half.x+h*.5*accel(q.x,u.x),half.y+h*.5*accel(q.y,u.y)};
            x+=h*(v+h*.5*a);v=maxd(target,v+h*a);
            peak=maxd(peak,norm({x*u.x+L*std::sin(q.x),x*u.y+L*std::sin(q.y)}));
            left-=h;
        }
        last=end;
    }
    void brake(int reason){if(!latch)latch=reason;target=0;}
    void sample(NS t){
        if(!latch&&t>=expires){advance(expires);brake(2);}
        advance(t);
    }
};
inline void plant(pid_t owner,Pipe&ready){
    priority(17);
    int ch=channel(ready);
    VirtualDrive d{};
    int nextIndex=0;
    for(;;){
        Command c{};
        NS limit=d.last&&!d.latch?d.expires:now()+3000*ms;
        int id=receive(ch,owner,c,limit);
        NS t=now();
        if(id<0){
            if(!d.last||d.latch)_exit(45);
            d.sample(t);continue;
        }
        if(c.op==ARM){
            require(!d.last&&c.epoch<=t&&speed(c.start)>0,"arm");
            d.init(c.start,c.epoch);
        }
        require(d.last!=0,"drive init");
        d.sample(t);
        if(c.op==BRAKE)d.brake(1);
        if(c.op==TRACK){
            if(c.index!=nextIndex||!(c.fraction>=0&&c.fraction<=1&&c.fraction*d.initial<=d.target+1e-8))d.brake(3);
            if(!d.latch){d.target=d.initial*c.fraction;d.expires=t+75*ms;}
            nextIndex=c.index+1;
        }
        Feedback fb{t-c.epoch,d.v,d.x,d.peak,d.q.x,d.q.y,d.latch,c.index};
        require(MsgReply(id,0,&fb,sizeof fb)==0,"drive ACK");
        if(c.op==FINISH)_exit(d.v<1e-7?0:47);
    }
}
} // namespace guest
