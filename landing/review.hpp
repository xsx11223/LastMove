#pragma once
// Last Move | retrospective hoist review. All coordinates in mm, Z positive up.
// No command or equipment interface. The same streaming logic runs in QNX and Wasm.
#include <cmath>
namespace lmreview {
struct Settings {double drop, lateral, swing, gap;}; // mm, mm, degrees, ms
struct Frame {
    int row, run;             // 1-based file line and consecutive block id
    double time,x,y,z,b,t;    // ms, mm, two rope angles in radians
    int alarm, angles;        // -1 unknown, 0 inactive, 1 active. angles=0 if absent
};
struct Result {
    double first, start, end, farRow, swingRow, mm, down, peak, instant, flags, duration, alarmRow;
};
static_assert(sizeof(Result)==12*sizeof(double),"record layout");
enum { TRAVEL=1, SWING=2, ALARM=4, SHORT=8, NO_ANGLES=16, UNKNOWN_ALARM=32, INSTANT_MISS=64 };
inline bool valid(Settings c){
    return c.drop>=5&&c.drop<=1000&&c.lateral>=1&&c.lateral<=10000&&c.swing>=.05&&c.swing<=90&&c.gap>=5&&c.gap<=5000;
}
inline bool valid(const Frame &f){
    return f.row>=2&&f.run>=1&&std::isfinite(f.time)&&std::abs(f.time)<9e15&&
        std::abs(f.x)<=1e8&&std::abs(f.y)<=1e8&&std::abs(f.z)<=1e8&&
        std::abs(f.b)<=3.142&&std::abs(f.t)<=3.142&&
        f.alarm>=-1&&f.alarm<=1&&(f.angles==0||f.angles==1);
}
inline double angle(const Frame& f){
    return f.angles?std::sqrt(f.b*f.b+f.t*f.t)*(180./3.141592653589793):-1.;
}
struct Engine {
    // At most 1024 samples in the trailing four seconds. Refuse overflow instead
    // of silently substituting a shorter lookback. No allocation during a run.
    static constexpr int cap=1024;
    Frame q[cap];
    Settings c;
    int count=0, head=0, gaps=0,blocks=0,seen=0,events=0;
    bool active=false;
    double started=0,quietSince=0,minZ=0,lastLow=0,rearm=0;
    Result last{};
    const Frame& at(int i)const{return q[(head+i)%cap];}
    void reset(Settings s){
        c=s;count=head=gaps=blocks=seen=events=0;active=false;
    }
    void interrupt(){count=head=0;active=false;}
    // Negative = invalid or out of order, 0 = sample only, 1 = confirmed descent.
    int push(const Frame& f){
        if(!valid(f)||!valid(c))return -1;
        bool fresh=!count;
        if(count){
            const auto& prev=at(count-1);
            if(f.row<=prev.row||f.run<prev.run)return -2;
            fresh=f.run!=prev.run;
            if(!fresh&&f.time<=prev.time)return -2;
            if(!fresh&&f.time-prev.time>c.gap){gaps++;fresh=true;}
        }
        if(fresh){
            interrupt();blocks++;started=rearm=f.time;
        }
        while(count&&f.time-at(0).time>4000.){head=(head+1)%cap;count--;}
        if(count>=cap)return -3;
        q[(head+count++)%cap]=f;seen++;
        if(active){
            if(f.z<minZ)minZ=f.z;
            if(lastLow-minZ>=2.){lastLow=minZ;quietSince=f.time;}
            if(f.z-minZ<c.drop-1.e-7&&f.time-quietSince<2000.)return 0;
            // A material rise, or two seconds without another 2 mm lower low.
            active=false;rearm=quietSince;
            if(f.z-minZ>=c.drop-1.e-7)rearm=f.time;
        }
        // Last maximum within the previous three seconds, after rearming.
        int k=count-1;
        for(int j=k-1;j>=0;--j){
            const Frame& g=at(j);
            if(f.time-g.time>3000.||g.time<rearm)break;
            if(g.z>at(k).z)k=j;
        }
        const Frame& top=at(k);
        if(top.z-f.z<c.drop-1.e-7)return 0;
        active=true;minZ=lastLow=f.z;quietSince=f.time;
        int left=k;
        while(left&&top.time-at(left-1).time<=1000.)left--;
        int flags=top.time-started<1000.?SHORT:0;
        double peak=-1.,far=0.;
        int farRow=top.row,peakRow=0,alarmRow=0;
        for(int j=left;j<count;j++){
            const Frame& g=at(j);
            if(g.alarm==1){flags|=ALARM;if(!alarmRow)alarmRow=g.row;}
            if(g.alarm<0)flags|=UNKNOWN_ALARM;
            if(j<=k){
                if(!g.angles)flags|=NO_ANGLES;
                const double a=angle(g);
                if(a>peak){peak=a;peakRow=g.row;}
            }
            if(j>=k){
                const double dx=g.x-top.x,dy=g.y-top.y,d=std::sqrt(dx*dx+dy*dy);
                if(d>far){far=d;farRow=g.row;}
            }
        }
        const double instant=angle(top);
        if(far>=c.lateral-1.e-7)flags|=TRAVEL;
        if(peak>=c.swing-1.e-9){
            flags|=SWING;
            if(instant>=0&&instant<c.swing-1.e-9)flags|=INSTANT_MISS;
        }
        last={double(at(left).row),double(top.row),double(f.row),double(farRow),double(peakRow),
              far,top.z-f.z,peak,instant,double(flags),f.time-top.time,double(alarmRow)};
        events++;
        return 1;
    }
};
} // namespace lmreview
