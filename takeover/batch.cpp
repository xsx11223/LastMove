#include "branch.hpp"
#include <cstdio>
#include <initializer_list>
#include <cstdlib>
using namespace branch;
static bool readFrame(FILE* in,Frame& a){
    return fscanf(in,"%d%d%lf%lf%lf%lf%lf%lf%d%d",&a.row,&a.run,&a.time,&a.x,&a.y,&a.z,&a.b,&a.t,&a.alarm,&a.angles)==10;
}
static void show(const Bank& b,int i){
    if(i<0){printf(" -");return;}
    auto p=b.entries[i];
    printf(" %d,%d,%.9f,%.9f,%.9f,%.3f",p.shape.gap,p.shape.early,p.travel,p.edge,p.residual,p.duration);
}
int main(int argc,char** argv){
    if(argc!=2&&argc!=5)return 2;
    FILE* f=fopen(argv[1],"r");if(!f)return 3;
    double L=argc==5?atof(argv[2]):3;
    int n=0;
    for(;;){
        Prefix a{};State s{};Bank b{},q{};
        int c=fgetc(f);
        while(c=='\n'||c=='\r'||c==' '||c=='\t')c=fgetc(f);
        if(c==EOF)break;
        ungetc(c,f);
        for(auto& x:a.f)if(!readFrame(f,x))return 4;
        int code=estimate(a,L,s);
        if(!code){
            propose(s,q);
            if(!verify(s,q,b))return 5;
        }
        printf("TEST %d %d %d %d %d",++n,a.f[2].row,code,s.n,b.count);
        if(!code){
            show(b,0);show(b,1);
            if(argc==5){
                Limits p{atof(argv[3]),atof(argv[4]),L};if(!valid(p))return 6;
                show(b,choose(b,p));
            }else{
                for(double room:{.05,.15,.30,.60})show(b,choose(b,{room,.90,L}));
            }
        }
        puts("");
    }
    if(ferror(f)||!n)return 7;
    fclose(f);printf("COMPLETE %d\n",n);
}
