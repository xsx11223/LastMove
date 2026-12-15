// One timed handoff per invocation of trial. Measurements before the cut are
// recorded. After it the only source of feedback is an independent virtual drive.
#include "plant.hpp"
using namespace guest;
static int reap(pid_t p,int flags=0){
    int status=0; pid_t result;
    do{result=waitpid(p,&status,flags);}while(result<0&&errno==EINTR);
    require(result==p,"wait");return status;
}
static bool trial(FILE*f,Window w,int line,int key,Policy policy,Fault fault,bool show){
    const Limits l{.3,.9,3};
    const Prefix before=prefix(w,1);
    State prev{},cur{};
    require(!estimate(before,l.length,prev)&&prev.row==line-1,"old input");
    auto gate=waitTest(before,prev,l);
    bool early=policy==EARLY&&gate.veto;
    Pipe rp,rd,hook,ack;
    pid_t me=getpid(),remote=fork();require(remote>=0,"fork planner");
    if(!remote)planner(me,rp,hook,ack);
    int pc=connectTo(remote,rp.get());
    pid_t drive=fork();require(drive>=0,"fork drive");
    if(!drive)plant(me,rd);
    int dc=connectTo(drive,rd.get());
    pid_t observer=fork();require(observer>=0,"fork observer");
    if(!observer)inject(remote,fault,hook,ack);
    if(show){
        printf("LM_CASE %d  PLANNER %d  EXECUTOR %d  DRIVE %d  INJECTOR %d\n",line,remote,me,drive,observer);
        printf("LM_CACHE row=%d  policy=%s  fault=%s  FIFO 10/16/17\n",prev.row,
               policy==RESET?"reset":policy==FIXED?"fixed":"guard",early?"none":label(fault));fflush(stdout);
    }
    rp.done();rd.done();ack.done();
    Pulse timer;
    uint32_t session=uint32_t(remote)^uint32_t(now());
    Ticket old{},fresh{};
    NS begin=now();
    int er=request(pc,Query{session,1,prev,l},old,begin+35*ms);
    require(!er&&validTicket(old,prev,session,1)&&fits(primary(prev,old),l),"initial cache");
    NS committed=now()-begin;
    require(committed<35*ms,"commit deadline");
    NS epoch=begin;
    double used=0;
    if(!early){
        NS at=begin+NS(gate.horizon*1e9+.5);timer.until(at);
        epoch=now();
        require(next(f,w)==1&&w.f[3].row==line,"read new frame");
        require(!estimate(prefix(w,1),3,cur),"current input");
        require(w.f[3].time-w.f[2].time==gate.horizon*1000,"frame spacing");
        if(policy!=RESET)used=moved(w);
    }else{cur=prev;hook.post(0);}
    hook.done();
    Feedback data[92]{};
    int samples=0;
    auto command=[&](int op,int i,double pct){
        require(samples<92,"telemetry capacity");
        Command c{op,i,epoch,pct,{}};
        if(op==ARM)c.start=cur;
        require(!request(dc,c,data[samples],now()+25*ms),"feedback timeout");
        return data[samples++];
    };
    Feedback fb=command(ARM,-1,1);
    Limits room=remaining(l,used);
    int rc=0;bool cache=false;
    NS asked=now()-epoch;
    if(!early){
        rc=request(pc,Query{session,2,cur,room},fresh,epoch+35*ms);
        cache=rc||now()>=epoch+35*ms||!validTicket(fresh,cur,session,2);
    }
    NS response=now()-epoch;
    Result r{};
    if(early){r.chosen=primary(prev,old);r.checks=1;r.action=r.chosen.shape.gap?ADAPT:DIRECT;}
    else if(cache)r=transfer(prev,old,cur,l,used);
    else{
        r.chosen=primary(cur,fresh);r.checks=1;
        r.action=fits(r.chosen,room)?(r.chosen.shape.gap?ADAPT:DIRECT):ESCALATE;
    }
    NS decision=now()-epoch;
    bool missed=decision>=period;
    Shape h=r.chosen.shape;
    int count=h.gap+cur.n;
    double fraction=1;
    int stoppedByFeedback=0;
    NS worst=0;
    for(int i=0;i<88;i++){
        NS due=epoch+(i+1)*period;
        timer.until(due);
        if(fault==GAP&&i==0&&!early)continue; // one missing message, >75 ms since ARM
        NS wall=now(),late=wall>due?wall-due:0;
        if(late>worst)worst=late;
        if(i<count)fraction=maxd(0,fraction-portion(h,cur.n,i));else fraction=0;
        if(i==count-1)fraction=0;
        if(fb.latch||r.action==ESCALATE||missed||late>=period||stoppedByFeedback)fb=command(BRAKE,i,0);
        else fb=command(TRACK,i,fraction);
        // The 50 ms hold has already elapsed at the first feedback. Check
        // instantaneous stopping distance against the remaining reserve.
        if(!fb.latch&&fb.pos+fb.speed*fb.speed/(2*decel)+margin>room.rail+1e-9){
            stoppedByFeedback=1;fb=command(BRAKE,i,0);
        }
        if(fb.speed<1e-7&&i>=0)break;
    }
    fb=command(FINISH,-2,0);
    int observed=0,status=0;
    if(early||fault==FREEZE){
        if(!early){
            int stopped=reap(remote,WUNTRACED);
            require(WIFSTOPPED(stopped),"freeze observation");observed=WSTOPSIG(stopped);
        }
        require(remote>1&&kill(remote,SIGKILL)==0,"cleanup");
    }
    status=reap(remote);
    int sig=WIFSIGNALED(status)?WTERMSIG(status):0;
    int worker=reap(drive),injector=reap(observer);
    ConnectDetach(pc);ConnectDetach(dc);
    bool ok=!missed&&WIFEXITED(worker)&&!WEXITSTATUS(worker)&&WIFEXITED(injector)&&!WEXITSTATUS(injector)&&fb.speed<1e-7;
    if(!early){
        if(fault==FREEZE)ok=ok&&observed==SIGSTOP&&rc==ETIMEDOUT&&cache;
        else if(fault==KILLED)ok=ok&&sig==SIGKILL&&(rc==ESRCH||rc==EBADF)&&cache;
        else if(fault==BAD||fault==STALE)ok=ok&&!rc&&cache&&WIFEXITED(status)&&!WEXITSTATUS(status);
        else ok=ok&&!rc&&!cache&&WIFEXITED(status)&&!WEXITSTATUS(status);
        if(fault==GAP)ok=ok&&fb.latch==2;
    }
    if(show){
        printf("LM_REPLY row=%d  rc=%d  stop=%d  elapsed=%.1fms  decision=%.3fms\n",
            cur.row,rc,observed,(epoch-begin)*1e-6,decision*1e-6);
        printf("LM_DRIVE %s  travel=%.2fmm  remaining=%.1fmm  v=%.4f  latch=%d\n",
            early?"EARLY":r.action==ESCALATE?"ESCALATE":cache?"RECHECK":"FRESH",fb.pos*1000,room.rail*1000,fb.speed,fb.latch);
        fflush(stdout);
    }
    printf("RUN %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %lld %lld %lld %lld %lld %lld %.9f %.9f %.9f %.9f %.9f %.9f %.9f %d %d %d\n",
           key,line,policy,fault,me,remote,drive,observer,prev.row,cur.row,early,rc,observed,sig,cache,
           r.action,r.checks,cur.n,h.gap,h.early,fb.latch,(long long)committed,(long long)(epoch-begin),
           (long long)asked,(long long)response,(long long)decision,(long long)worst,used,speed(cur),r.chosen.travel,r.chosen.edge,
           fb.pos,fb.radius,fb.speed,samples,stoppedByFeedback,ok);
    if(show)for(int k=0;k<samples;k++){
        auto&d=data[k]; printf("FB %d %d %lld %.9f %.9f %.9f %.9f %.9f %d\n",
            key,d.index,(long long)d.stamp,d.speed,d.pos,d.radius,d.qx,d.qy,d.latch);
    }
    fflush(stdout);return ok;
}
int main(int argc,char**argv){
    if(argc!=3)return 2;
    priority(16);
    FILE*list=fopen(argv[2],"r");if(!list)return 3;
    int line,policy,fault,show,n=0,passed=0;
    printf("LM_START QNX native IPC | absolute timeout | pulse clock | virtual drive\n");fflush(stdout);
    while(fscanf(list,"%d%d%d%d",&line,&policy,&fault,&show)==4){
        if(policy<0||policy>2||fault<0||fault>5)return 4;
        FILE*f=fopen(argv[1],"r");
        require(f&&header(f),"file");
        Window w{};
        while(w.f[3].row<line-1)require(next(f,w)==1,"previous line");
        passed+=trial(f,w,line,++n,Policy(policy),Fault(fault),show);
        fclose(f);
    }
    printf("LM_RESULT %d of %d\n",passed,n);
    return n&&passed==n?0:1;
}
