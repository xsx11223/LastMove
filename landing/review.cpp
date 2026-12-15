// Offline command line audit. QNX adds isolated ingestion and a bounded watchdog.
#include "review.hpp"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cerrno>
#ifdef __QNXNTO__
#include <sys/neutrino.h>
#include <sys/utsname.h>
#include <sys/wait.h>
#include <unistd.h>
#include <signal.h>
#include <time.h>
#include <stdint.h>
#endif
using namespace lmreview;
static Engine core;
struct Message {int status;Frame f;};
static Message readOne(FILE *in){
    Message a{};Frame &f=a.f;char line[512],extra;
    if(!fgets(line,sizeof line,in)){a.status=ferror(in)?-1:0;return a;}
    int n=std::sscanf(line,"%d %d %lf %lf %lf %lf %lf %lf %d %d %c",&f.row,&f.run,&f.time,&f.x,&f.y,&f.z,&f.b,&f.t,&f.alarm,&f.angles,&extra);
    a.status=n==10&&(std::strchr(line,'\n')||feof(in))?1:-1;
    return a;
}
static int process(const Frame& f){
    const int code=core.push(f);
    if(code<0){std::printf("LMR_ERROR %d %d\n",f.row,code);return 1;}
    if(code){
        const auto& r=core.last;
        std::printf("LMR_EVENT %.0f %.0f %.0f %.0f %.0f %.6f %.6f %.8f %.8f %.0f %.0f %.0f\n",
            r.first,r.start,r.end,r.farRow,r.swingRow,r.mm,r.down,r.peak,r.instant,r.flags,r.duration,r.alarmRow);
    }
    return 0;
}
#ifdef __QNXNTO__
static uint64_t clockNs(){
    timespec ts{};clock_gettime(CLOCK_MONOTONIC,&ts);
    return uint64_t(ts.tv_sec)*1000000000ull+uint64_t(ts.tv_nsec);
}
static void reader(FILE *in,pid_t parent,int chid,int trigger){
    int co=ConnectAttach(0,parent,chid,_NTO_SIDE_CHANNEL,0);
    if(co<0)_exit(44);
    for(;;){
        const Message m=readOne(in);
        if(MsgSend(co,&m,sizeof m,nullptr,0)<0)_exit(45);
        if(m.status!=1)_exit(m.status?46:0);
        // Fault is deliberately confined to this test child, after acknowledgement.
        if(trigger&&m.f.row==trigger)raise(SIGKILL);
    }
}
static int collect(FILE *in,int trigger){
    utsname os{};uname(&os);
    int ch=ChannelCreate(0);if(ch<0)return 31;
    const pid_t supervisor=getpid();
    std::fflush(stdout);
    pid_t pid=fork();
    if(pid<0)return 32;
    if(!pid){reader(in,supervisor,ch,trigger);_exit(47);}
    std::printf("LMR_QNX %s %s %d %d %d\n",os.release,os.machine,int(supervisor),int(pid),trigger);
    bool stale=false,done=false;uint64_t last=clockNs(),delay=0;
    for(;;){
        union {Message m;struct _pulse p;} data{};
        _msg_info inf{};
        uint64_t until=last+(core.seen?750000000ull:10000000000ull);
        if(TimerTimeout(CLOCK_MONOTONIC,_NTO_TIMEOUT_RECEIVE|TIMER_ABSTIME,nullptr,&until,nullptr)<0)break;
        int rid=MsgReceive(ch,&data,sizeof data,&inf);
        if(rid<0){
            if(errno==EINTR)continue;
            if(errno==ETIMEDOUT){delay=clockNs()-last;stale=true;}
            break;
        }
        if(!rid)continue;
        if(inf.pid!=pid||inf.srcmsglen!=int(sizeof(Message))){MsgError(rid,EINVAL);continue;}
        if(data.m.status<0||(data.m.status==1&&process(data.m.f))){MsgError(rid,EINVAL);break;}
        last=clockNs();
        if(MsgReply(rid,0,nullptr,0)<0)break;
        if(!data.m.status){done=true;break;}
    }
    int st=0;pid_t w=waitpid(pid,&st,WNOHANG);
    if(!w&&!done)kill(pid,SIGKILL);
    if(!w){do{w=waitpid(pid,&st,0);}while(w<0&&errno==EINTR);}
    ChannelDestroy(ch);
    if(w!=pid)return 33;
    if(stale){
        const int sig=WIFSIGNALED(st)?WTERMSIG(st):0;
        int sourceRow=0;
        if(core.count){
            const auto& end=core.at(core.count-1);
            sourceRow=end.row;
            for(int i=0;i<core.count;i++){
                auto &f=core.at(i);
                if(end.time-f.time<=1000.)
                    std::printf("LMR_KEEP %d %d %.0f %.6f %.6f %.6f %.10g %.10g %d %d\n",f.row,f.run,f.time,f.x,f.y,f.z,f.b,f.t,f.alarm,f.angles);
            }
        }
        core.interrupt();
        std::printf("LMR_STALE %d %d %llu %d\n",sourceRow,sig,(unsigned long long)delay,core.count);
        // 20 denotes incomplete input, even for a deliberate interruption.
        return 20;
    }
    return done&&WIFEXITED(st)&&WEXITSTATUS(st)==0&&!trigger?0:34;
}
#endif
int main(int argc,char** argv){
    if(argc!=2&&argc!=4)return 2;
    FILE *in=std::strcmp(argv[1],"-")==0?stdin:std::fopen(argv[1],"r");
    if(!in)return 3;
    char first[256],extra;Settings s{};
    if(!fgets(first,sizeof first,in)||std::sscanf(first,"LMR1 %lf %lf %lf %lf %c",&s.drop,&s.lateral,&s.swing,&s.gap,&extra)!=4||!valid(s))return 4;
    core.reset(s);
#ifdef __QNXNTO__
    if(argc==4&&(std::strcmp(argv[2],"--probe")||std::atoi(argv[3])<2))return 5;
    int rc=collect(in,argc==4?std::atoi(argv[3]):0);
    if(rc)return rc;
#else
    if(argc!=2)return 5;
    for(;;){const Message m=readOne(in);if(m.status==0)break;if(m.status<0||process(m.f))return 6;}
#endif
    if(!core.seen)return 7;
    std::printf("LMR_DONE %d %d %d %d\n",core.seen,core.events,core.blocks,core.gaps);
    return 0;
}
