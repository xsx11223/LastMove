#include "scan.hpp"
#include <initializer_list>
// Counterfactual controls use the same state, remaining space, ranker, and reserve.
// Compare only late, checkable handoffs where a direct stop fits and the veto stayed off.
using namespace relay;
int main(int argc,char**argv){
    if(argc!=2)return 2;
    FILE*f=fopen(argv[1],"r"); if(!f||!header(f))return 3;
    Window w{};int n=0,code;
    const Limits l{.30,.90,3};
    puts("line,run,n,half,plain_gap,plain_share,clip_gap,clip_share,local_gap,local_share,relay_gap,relay_share,full_gap,full_share,checks");
    while((code=next(f,w))>0){
        if(++n<4)continue;
        State prev{},s{};
        auto p=prefix(w,0);
        if(estimate(p,3,prev)||waitTest(p,prev,l).veto||estimate(prefix(w,1),3,s))continue;
        auto ticket=plan(prev,l,1,1);if(!fits(primary(prev,ticket),l))continue;
        const double used=moved(w);
        const auto room=remaining(l,used);
        auto r=transfer(prev,ticket,s,l,used);
        if(r.action==ESCALATE||!fits(r.direct,room))continue;
        const auto full=primary(s,plan(s,room,1,2));
        auto fixed=assess(s,{s.half,2});
        const auto plain=fits(fixed,room)?fixed:r.direct;
        const double spare=(room.rail-margin)/(speed(s)*step)-1-s.n*.5;
        const int maxGap=int(maxd(0,spare)*2+1e-9);
        Bank b{};b.entries[b.count++]=r.direct;
        if(maxGap>0)b.entries[b.count++]=assess(s,{maxGap<s.half?maxGap:s.half,2});
        const auto clip=b.entries[choose(b,room)];
        // Same search budget without any previous optimum or split preferences.
        Ticket blind{1,1,prev.row,{s.half,s.half,s.half},0,4};
        const auto local=transfer(prev,blind,s,l,used).chosen;
        printf("%d,%d,%d,%d",s.row,w.f[3].run,s.n,int(fits(fixed,room)));
        for(auto q:{plain,clip,local,r.chosen,full}){
            if(!fits(q,room))return 4;
            printf(",%d,%d",q.shape.gap,q.shape.early);
        }
        printf(",%d\n",r.checks);
    }
    fclose(f);
    return code<0||n<4?5:0;
}
