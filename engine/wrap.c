#include <math.h>
#include "finders.h"
#include "generator.h"
#include "util.h"
#include <stdlib.h>
#include <string.h>
#define X(n) __attribute__((export_name(#n)))
static Generator G[2]; static int out[200000]; static float hts[40000]; static int curmc;
X(outp) int *outp(void){return out;}
X(htp) float *htp(void){return hts;}
X(setup) void setup(int mc,unsigned lo,unsigned hi){
  uint64_t s=((uint64_t)hi<<32)|lo; curmc=mc;
  for(int i=0;i<2;i++){memset(&G[i],0,sizeof(Generator));setupGenerator(&G[i],mc,i?LARGE_BIOMES:0);applySeed(&G[i],DIM_OVERWORLD,s);}
}
/* one point per cell, x/z in 4-block units; surface biome uses depth 0 */
X(area) void area(int slot,int x,int z,int step,int w,int h){
  uint64_t dat=0; Generator*g=&G[slot];
  for(int j=0;j<h;j++)for(int i=0;i<w;i++){
    int64_t np[6]; sampleBiomeNoise(&g->bn,np,x+i*step,0,z+j*step,0,SAMPLE_NO_BIOME);
    hts[j*w+i]=np[NP_DEPTH]/76.0f; np[NP_DEPTH]=0;
    out[j*w+i]=climateToBiome(g->mc,(const uint64_t*)np,&dat);
  }
}
X(structs) int structs(int slot,int type,int x0,int z0,int x1,int z1){
  StructureConfig c; int n=0; Generator*g=&G[slot];
  if(!getStructureConfig(type,curmc,&c)||c.dim!=DIM_OVERWORLD)return 0;
  int s=c.regionSize*16;
  for(int rz=floordiv(z0,s);rz<=floordiv(z1,s);rz++)for(int rx=floordiv(x0,s);rx<=floordiv(x1,s);rx++){
    Pos p; if(!getStructurePos(type,curmc,g->seed,rx,rz,&p))continue;
    if(p.x<x0||p.x>=x1||p.z<z0||p.z>=z1)continue;
    if(!isViableStructurePos(type,g,p.x,p.z,0)||!isViableStructureTerrain(type,g,p.x,p.z))continue;
    if(n<50000){out[2*n]=p.x;out[2*n+1]=p.z;n++;}
  } return n;
}
X(strongholds) int strongholds(int slot,int max){
  StrongholdIter sh; initFirstStronghold(&sh,curmc,G[slot].seed); int n=0;
  while(n<max){int r=nextStronghold(&sh,&G[slot]);out[2*n]=sh.pos.x;out[2*n+1]=sh.pos.z;n++;if(r<=0)break;} return n;
}
X(bname) const char*bname(int id){return biome2str(curmc,id);}
X(bcolors) unsigned char*bcolors(void){static unsigned char c[256][3];initBiomeColors(c);static const int o[][2]={{7,0x4a86d8},{11,0xa8c8ee},{0,0x2f62b3},{24,0x234d94},{44,0x35a0c4},{45,0x3380bf},{46,0x3a68ac},{47,0x2b82a8},{48,0x28699f},{49,0x2c5390},{10,0x7f9fd0},{50,0x6886bb}};for(int i=0;i<12;i++){c[o[i][0]][0]=o[i][1]>>16;c[o[i][0]][1]=o[i][1]>>8;c[o[i][0]][2]=o[i][1];}return &c[0][0];}
/* seed search: 4 samples per border edge, edges pre-shuffled so a prefix is a fair subset */
#define ME 40000
static int EX[ME*4],EZ[ME*4]; static float EH[ME*4]; static unsigned char EG[ME*4],GR[256]; static double res[6];
X(ex) int*ex(void){return EX;} X(ez) int*ez(void){return EZ;} X(eh) float*eh(void){return EH;} X(eg) unsigned char*eg(void){return EG;} X(gr) unsigned char*gr(void){return GR;} X(resp) double*resp(void){return res;}
static double score(const Generator*g,int n,int bio,double*o){
  double c[3]={0,0,0},b=0; uint64_t dat=0;
  for(int e=0;e<n;e++){ double d=0;
    for(int q=e*4;q<e*4+4;q++){ int64_t np[6]; sampleBiomeNoise(&g->bn,np,EX[q],0,EZ[q],0,SAMPLE_NO_BIOME);
      float y=np[NP_DEPTH]/76.0f,a=EH[q]; d+=fabsf(a-y)/(a<60&&y<60?3:1);
      if(bio){np[NP_DEPTH]=0;int k=GR[climateToBiome(g->mc,(const uint64_t*)np,&dat)&255];b+=!k||!EG[q]||k==EG[q];} }
    d/=4; c[d<10?0:d<30?1:2]++; }
  double h=(c[0]+.3*c[1])/n; b/=4.0*n; if(o){o[1]=c[0]/n;o[2]=c[2]/n;o[3]=b;} return bio?(h+b)/2:h;
}
static uint64_t mix(uint64_t*s){uint64_t z=(*s+=0x9e3779b97f4a7c15ULL);z=(z^(z>>30))*0xbf58476d1ce4e5b9ULL;z=(z^(z>>27))*0x94d049bb133111ebULL;return z^(z>>31);}
/* tries `count` seeds, res = score, close, cliff, biome of the best above bar; returns 1 and seed in out[0..1] */
X(hunt) int hunt(int slot,int n,int bio,int count,unsigned lo,unsigned hi,double bar){
  static Generator T; T=G[slot]; uint64_t s=((uint64_t)hi<<32)|lo; int hit=0,m=n<150?n:150;
  while(count--){ uint64_t sd=mix(&s); setBiomeSeed(&T.bn,sd,slot); if(m<n&&score(&T,m,bio,0)<bar-.06)continue;
    double o[4]; double v=score(&T,n,bio,o); if(v>bar){bar=v;hit=1;res[0]=v;res[1]=o[1];res[2]=o[2];res[3]=o[3];out[0]=(int)sd;out[1]=(int)(sd>>32);} } return hit;
}
X(rate) void rate(int slot,int n,int bio){double o[4];res[0]=score(&G[slot],n,bio,o);res[1]=o[1];res[2]=o[2];double p[4];score(&G[slot],n,1,p);res[3]=p[3];}
