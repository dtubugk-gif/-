require('../js/sim.js');require('../js/robot.js');require('../js/levels.js');
const {Levels,robotPlay}=globalThis;let ok=0,tot=0;const why={};const T=Date.now();const from=+process.argv[2]||0,to=+process.argv[3]||10;
for(let w=from;w<to;w++){let line=[];for(let n=0;n<19;n+=3){let good=0,nul=0,t=0;const K=6;for(let s=0;s<K;s++){const m=Levels.make({w,n,seed:s*7919+w*131+n});if(!m){nul++;continue}let r=robotPlay(m,{falls:0,limit:70});if(!r.won)r=robotPlay(m,{falls:0,limit:70,speed:2.2,t0:1.3});if(r.won){good++;t+=r.time}}line.push(`${good}/${K-nul} ${(t/good||0).toFixed(0)}s`)}console.log(w,line.join(' | '))}
console.log((Date.now()-T)/1000+'s');
