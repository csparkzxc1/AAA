const fs=require('fs'),{Sim,C}=require('../game/sim.js');
const J=f=>JSON.parse(fs.readFileSync(__dirname+'/../game/data/'+f));
const s=new Sim(J('roads.json'),J('demand.json'),J('projection.json'));
// projection vs exported screen coords of demand points
let e=0; for(const d of s.demand){const p=s.project(d.lon,d.lat); e=Math.max(e,Math.hypot(p.x-d.x,p.y-d.y));}
console.log('demand reprojection max err px',e.toFixed(2));
const at=(lon,lat)=>{const p=s.project(lon,lat); const r=s.addStop(p.x,p.y,250); if(r)console.log('ERR',r); return s.stops.length-1;};
const a=at(126.9707,37.5556), b=at(126.9850,37.5636), c=at(126.9920,37.5662);
console.log(s.addLine([a,b,c]), 'len',s.lines[0].path.len.toFixed(0),'pts',s.lines[0].path.pts.length);
console.log(s.stops.map(x=>[x.R.toFixed(0),x.O.toFixed(0),x.H.toFixed(0),x.names.join('/')]));
console.log(s.addBus(s.lines[0]),s.addBus(s.lines[0]));
const t=Date.now(); s.update(240); console.log('2 days ms',Date.now()-t, s.history, s.money|0, s.state);
