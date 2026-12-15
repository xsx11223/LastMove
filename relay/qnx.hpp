#pragma once
#include "scan.hpp"
#include <sys/neutrino.h>
#include <sys/wait.h>
#include <unistd.h>
#include <signal.h>
#include <time.h>
#include <sched.h>
#include <cerrno>
#include <cstdlib>
#include <cstring>
namespace guest {
using namespace relay;
using NS=uint64_t;
constexpr NS ms=1000000,period=50*ms;
inline void require(bool val,const char* what){
    if(!val){fprintf(stderr,"FAULT %s %d\n",what,errno);_exit(31);}
}
inline NS now(){
    timespec t{};require(!clock_gettime(CLOCK_MONOTONIC,&t),"clock");
    return NS(t.tv_sec)*1000000000+t.tv_nsec;
}
inline void priority(int level){
    sched_param p{};p.sched_priority=level;
    require(sched_setscheduler(0,SCHED_FIFO,&p)>=0,"SCHED_FIFO");
    require(sched_getscheduler(0)==SCHED_FIFO&&sched_getparam(0,&p)==0&&p.sched_priority==level,"priority");
}
inline int connectTo(pid_t pid,int ch){
    int co=ConnectAttach(0,pid,ch,_NTO_SIDE_CHANNEL,0);
    require(co>=0,"attach");return co;
}
class Pulse {
    int ch,co;timer_t tim{};
public:
    Pulse(){
        ch=ChannelCreate(_NTO_CHF_PRIVATE);
        require(ch>=0,"tick channel");co=connectTo(0,ch);
        sigevent ev{};
        SIGEV_PULSE_INIT(&ev,co,SIGEV_PULSE_PRIO_INHERIT,_PULSE_CODE_MINAVAIL,0);
        require(!timer_create(CLOCK_MONOTONIC,&ev,&tim),"pulse timer");
    }
    void until(NS deadline){
        if(now()>=deadline)return;
        itimerspec st{}; st.it_value={time_t(deadline/1000000000),long(deadline%1000000000)};
        require(!timer_settime(tim,TIMER_ABSTIME,&st,nullptr),"absolute pulse");
        _pulse p{};NS cap=deadline+500*ms;
        require(TimerTimeout(CLOCK_MONOTONIC,_NTO_TIMEOUT_RECEIVE|TIMER_ABSTIME,nullptr,&cap,nullptr)>=0,"pulse timeout");
        require(!MsgReceivePulse(ch,&p,sizeof p,nullptr)&&p.code==_PULSE_CODE_MINAVAIL,"pulse");
    }
    ~Pulse(){timer_delete(tim);ConnectDetach(co);ChannelDestroy(ch);}
};
template<class T,class U> int request(int co,const T&q,U&out,NS limit){
    if(now()>=limit)return ETIMEDOUT;
    if(TimerTimeout(CLOCK_MONOTONIC,_NTO_TIMEOUT_SEND|_NTO_TIMEOUT_REPLY|TIMER_ABSTIME,nullptr,&limit,nullptr)<0)return EINVAL;
    return MsgSend(co,&q,sizeof q,&out,sizeof out)<0?errno:0;
}
struct Pipe{
    int p[2];
    Pipe(){require(!pipe(p),"pipe");}
    void post(int v){require(write(p[1],&v,sizeof v)==sizeof v,"post");}
    int get(){int v;require(read(p[0],&v,sizeof v)==sizeof v,"get");return v;}
    void done(){close(p[0]);close(p[1]);}
};
inline int channel(Pipe&ready){
    int ch=ChannelCreate(_NTO_CHF_FIXED_PRIORITY);
    require(ch>=0,"channel");ready.post(ch);return ch;
}
template<class T> int receive(int ch,pid_t owner,T&v,NS limit){
    union {T data;struct _pulse pulse;} in{};
    for(;;){
        _msg_info info{};
        if(now()>=limit)return -1;
        require(TimerTimeout(CLOCK_MONOTONIC,_NTO_TIMEOUT_RECEIVE|TIMER_ABSTIME,nullptr,&limit,nullptr)>=0,"receive guard");
        int id=MsgReceive(ch,&in,sizeof in,&info);
        if(id<0&&errno==ETIMEDOUT)return -1;
        require(id>=0,"receive");
        if(!id)continue;
        if(info.pid!=owner||info.srcmsglen!=int(sizeof(T))){MsgError(id,EINVAL);continue;}
        v=in.data;return id;
    }
}
struct Query{uint32_t session,seq; State state; Limits limits;};
enum Fault {OKAY,FREEZE,KILLED,STALE,BAD,GAP};
enum Policy {RESET,FIXED,EARLY};
inline const char* label(int f){
    const char* names[]={"healthy","freeze","kill","old_row","bad_shape","lost_link"};
    return names[f];
}
// The hook exposes receipt to a separate injector. No test mode in Query.
// Stop / kill happens while the executor is blocked waiting for a reply.
inline void planner(pid_t parent,Pipe&ready,Pipe&seen,Pipe&release){
    priority(10);
    int ch=channel(ready);
    for(int i=0;i<2;i++){
        Query q{};
        int id=receive(ch,parent,q,now()+3000*ms);
        if(id<0)_exit(41);
        int hook=0;
        if(i){seen.post(1);hook=release.get();}
        Ticket t=plan(q.state,q.limits,q.session,q.seq);
        if(hook==STALE)--t.row;
        if(hook==BAD)t.gap[1]=500;
        require(MsgReply(id,0,&t,sizeof t)>=0,"planner reply");
    }
    _exit(0);
}
inline void inject(pid_t child,Fault f,Pipe&seen,Pipe&release){
    priority(15);
    if(seen.get()){
        if(f==FREEZE||f==KILLED){
            require(child>1&&kill(child,f==FREEZE?SIGSTOP:SIGKILL)==0,"signal child");
        }else release.post(f);
    }
    _exit(0);
}
} // namespace guest
