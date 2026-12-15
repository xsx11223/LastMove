#include "review.hpp"
using namespace lmreview;
static Engine engine;
extern "C" int begin_review(double height,double travel,double angleDeg,double gap){
    engine.reset({height,travel,angleDeg,gap});return valid(engine.c);
}
extern "C" int sample(int row,int run,double time,double x,double y,double z,double bridge,double trolley,int alarm,int angles){
    return engine.push({row,run,time,x,y,z,bridge,trolley,alarm,angles});
}
extern "C" Result* result(){return &engine.last;}
extern "C" int breaks(){return engine.gaps;}
