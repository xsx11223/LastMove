#include "scan.hpp"
#include <cstdlib>
#include <cstring>
using namespace relay;
int main(int argc,char**argv){
    if(argc<2||argc>3)return 2;
    FILE*f=fopen(argv[1],"r");
    if(!f||!header(f))return 3;
    bool brief=argc==3&&!strcmp(argv[2],"--summary");
    if(argc==3&&!brief)return 4;
    Limits limits{.3,.9,3};
    Window w{};int n=0,code,counts[2][5]={};
    uint64_t hash=14695981039346656037ULL;
    auto mix=[&](int x){hash=(hash^uint32_t(x))*1099511628211ULL;};
    if(!brief)puts("line,run,fixed,action,reason,checks,used,stale_ok,stale_x,stale_y,stale_sway,gap,share,x,y,sway,direct_x,direct_y,direct_sway,veto,need,latest,prior_x,prior_y,prior_gap,prior_share");
    while((code=next(f,w))>0){
        if(++n<4)continue;
        auto old=prefix(w,0); State s{};Wait gate{}; Score prev{};
        if(!estimate(old,limits.length,s)){
            gate=waitTest(old,s,limits);
            prev=primary(s,plan(s,limits,1,1));
        }
        for(int j=0;j<2;j++){
            auto r=run(w,limits,j);
            auto p=r.chosen;
            counts[j][r.action]++;
            mix(w.f[3].row);mix(j);mix(r.action);mix(r.code);mix(r.oldFits);mix(p.shape.gap);mix(p.shape.early);
            mix(int(p.travel*1e6+.5));mix(int(p.edge*1e6+.5));mix(int(p.residual*1e6+.5));
            mix(gate.veto); mix(int(gate.need*1e6+.5)); mix(prev.shape.gap);mix(prev.shape.early);
            if(!brief)printf("%d,%d,%d,%d,%d,%d,%.9f,%d,%.9f,%.9f,%.9f,%d,%d,%.9f,%.9f,%.9f,%.9f,%.9f,%.9f,%d,%.9f,%.9f,%.9f,%.9f,%d,%d\n",
               w.f[3].row,w.f[3].run,j,r.action,r.code,r.checks,r.used,int(r.oldFits),r.stale.travel,r.stale.edge,
               r.stale.residual,p.shape.gap,p.shape.early,p.travel,p.edge,p.residual,r.direct.travel,r.direct.edge,r.direct.residual,
               int(gate.veto),gate.need,gate.latest,prev.travel,prev.edge,prev.shape.gap,prev.shape.early);
        }
    }
    fclose(f);
    if(code<0||n<4)return 5;
    FILE*out=brief?stdout:stderr;
    for(int j=0;j<2;j++)fprintf(out,"SCAN %s %d split=%d direct=%d escalate=%d unknown=%d no_cache=%d\n",
         j?"fixed":"reset",n-3,counts[j][0],counts[j][1],counts[j][2],counts[j][3],counts[j][4]);
    fprintf(out,"DIGEST %016llx\n",(unsigned long long)hash);
}
