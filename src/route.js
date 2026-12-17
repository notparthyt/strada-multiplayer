import {Vector3, MathUtils} from 'three'
export const {clamp,lerp}=MathUtils
export const mix=lerp
export const TAU=Math.PI*2
export const LENGTH=24000, STAGE=4000, CHUNK=80, PAVE=4.25, RAIL=4.68
let loadedCircuit=null
let circuitWallSegments=[]
export function setActiveCircuit(data){loadedCircuit=data}
export function setCircuitWallMeshes(root){
  circuitWallSegments=[]
  if(!root)return
  root.updateMatrixWorld(true)
  root.traverse(object=>{
    if(!object.isMesh||!object.geometry||!/^Track_Collider_Wall/.test(object.name))return
    const position=object.geometry.getAttribute('position')
    const index=object.geometry.getIndex()
    if(!position)return
    const vertex=(i,target=new Vector3())=>target.fromBufferAttribute(position,i).applyMatrix4(object.matrixWorld)
    const addSegment=(a,b)=>{
      const dx=b.x-a.x,dz=b.z-a.z
      const horizontal=Math.hypot(dx,dz)
      if(horizontal<.75)return
      circuitWallSegments.push({ax:a.x,az:a.z,bx:b.x,bz:b.z,horizontal,
        ay:a.y,by:b.y})
    }
    if(index){
      for(let i=0;i<index.count;i+=3){
        const a=vertex(index.getX(i)),b=vertex(index.getX(i+1)),c=vertex(index.getX(i+2))
        addSegment(a,b);addSegment(b,c);addSegment(c,a)
      }
    }else{
      for(let i=0;i<position.count;i+=3){
        const a=vertex(i),b=vertex(i+1),c=vertex(i+2)
        addSegment(a,b);addSegment(b,c);addSegment(c,a)
      }
    }
  })
}
export function circuitWallHit(x,z,radius=1.2){
  if(!loadedCircuit||!circuitWallSegments.length)return null
  let best=null
  for(const segment of circuitWallSegments){
    const abx=segment.bx-segment.ax,abz=segment.bz-segment.az
    const t=Math.max(0,Math.min(1,((x-segment.ax)*abx+(z-segment.az)*abz)/(segment.horizontal*segment.horizontal)))
    const px=segment.ax+abx*t,pz=segment.az+abz*t
    const dx=x-px,dz=z-pz,distance=Math.hypot(dx,dz)
    if(distance<radius&&( !best||distance<best.distance)){
      const nx=distance>1e-6?dx/distance:-abz/segment.horizontal
      const nz=distance>1e-6?dz/distance:abx/segment.horizontal
      best={distance,depth:radius-distance,nx,nz,px,pz}
    }
  }
  return best
}
export const isCircuitWorld=()=>!!loadedCircuit
export const activeWorldId=()=>loadedCircuit?.metadata.id||'strada'
export const activeWorldName=()=>loadedCircuit?.metadata.shortName||'Passo Sera'
export const circuitLength=()=>loadedCircuit?.metadata.lengthMeters||0
export const activeCircuit=()=>loadedCircuit
export const circuitStartPoint=()=>loadedCircuit?.samples?.[0]?.p ? [...loadedCircuit.samples[0].p] : null
export function circuitRacingOffset(d){
  if(!loadedCircuit?.samples)return 0
  const {a,b,t}=circuitSample(d)
  return mix(a.ro||0,b.ro||0,t)
}
export const sections=[
  {name:'Lago di Sera',label:'Lakeside',start:0},
  {name:'Bosco Verde',label:'Old forest',start:4000},
  {name:'San Luca',label:'The villages',start:8000},
  {name:'Val di Rocca',label:'Upper valley',start:12000},
  {name:'Passo delle Aquile',label:'Mountain pass',start:16000},
  {name:'Costa d’Oro',label:'Sunset coast',start:20000}
]
export const finishName='Punta Stella'
export const tunnels=[[1472,1648],[5352,5512],[7112,7352],[10400,10560],[12912,13128],[14800,14944],[16312,16720],[19040,19144],[21136,21336],[22960,23152]]
export const bridges=[[712,1032],[2896,3128],[5896,6080],[8936,9312],[11304,11576],[14104,14456],[17832,18144],[19712,19928],[20600,20976],[22520,22704],[23592,23792]]
export const switchbacks=[
  {start:16040,end:16190,side:1,lane:true,rise:3.2},
  {start:16760,end:16910,side:-1,lane:false,rise:-3.2},
  {start:16975,end:17125,side:1,lane:false,rise:3.2},
  {start:17190,end:17340,side:-1,lane:false,rise:-3.2},
  {start:17405,end:17555,side:1,lane:true,rise:3.2},
  {start:17620,end:17770,side:-1,lane:false,rise:-3.2},
  {start:18200,end:18350,side:1,lane:false,rise:3.2},
  {start:18420,end:18570,side:-1,lane:false,rise:-3.2}
]
export const underpass=switchbacks[4]
export function extraLaneWidth(d,side){
  if(loadedCircuit)return 0
  let width=0
  for(const turn of switchbacks){
    if(!turn.lane||turn.side!==side)continue
    width=Math.max(width,3.35*smooth(turn.start-18,turn.start+8,d)*
      (1-smooth(turn.end-8,turn.end+18,d)))
  }
  return width
}
export function shortcutDepth(d,l=0){
  if(loadedCircuit)return 0
  if(d<underpass.start||d>underpass.end||l*underpass.side<=PAVE+.05)return 0
  const t=(d-underpass.start)/(underpass.end-underpass.start)
  return 7.8*Math.sin(Math.PI*t)*smooth(PAVE+.05,PAVE+.65,l*underpass.side)
}
export const towns=[[2096,2392],[3248,3520],[7792,8544],[9632,9920],[10720,11112],[12128,12400],[15304,15648],[18640,18840],[21456,21920],[23232,23472]]
export const creeks=[[3720,4676],[4968,5264]]
export const forests=[[185,593],[1100,1440],[1730,1920],[2512,2776],[3696,5312],[5528,5856],[6224,7056],[7384,7624],[9440,9592],[11592,11960],[12600,12880],[13296,13904],[15016,15208],[15920,16200],[18360,18592],[19360,19648],[22064,22416]]
export const ranges=(d,arr,pad=0)=>{
  if(loadedCircuit&&(arr===tunnels||arr===bridges||arr===towns||arr===creeks||arr===forests))return null
  for(let i=0;i<arr.length;i++){
    const a=arr[i]
    if(d<a[0]-pad)return null
    if(d<=a[1]+pad)return a
  }
  return null
}
export function smooth(a,b,x){
  const f=clamp((x-a)/(b-a),0,1)
  return f*f*(3-2*f)
}
export function blend(d,list,pad){
  const m=ranges(d,list,pad)
  return m?smooth(-pad,0,Math.min(d-m[0],m[1]-d)):0
}
export function random(seed){
  let x=seed|0
  return ()=>{
    x=x+0x6d2b79f5|0
    let t=Math.imul(x^x>>>15,1|x)
    t=t+Math.imul(t^t>>>7,61|t)^t
    return ((t^t>>>14)>>>0)/4294967296
  }
}
function hash(i){
  let k=Math.imul(i^0x51b7028f,0x68e31da4)
  k=Math.imul(k^(k>>>14),0x1b56c4e9)
  return ((k^k>>>13)>>>0)/2147483648-1
}
export function noise(x,z){
  const i=Math.floor(x),j=Math.floor(z),fx=smooth(0,1,x-i),fz=smooth(0,1,z-j)
  const k=i+j*9311
  return mix(mix(hash(k),hash(k+1),fx),mix(hash(k+9311),hash(k+9312),fx),fz)
}
export const stageAt=d=>clamp(Math.floor(d/STAGE),0,sections.length-1)
export function timeStr(t){
  if(!(t>=0)||!Number.isFinite(t))return '–:––.–––'
  const ms=Math.floor(t*1000+1e-6)
  return String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')
}
// All world queries share the same arc length table. Positive offset is the uphill shoulder.
const pad=1600, size=LENGTH+pad*2+10
const X=new Float64Array(size), Z=new Float64Array(size), Y=new Float64Array(size),
      A=new Float64Array(size), K=new Float64Array(size), S=new Float64Array(size), B=new Float64Array(size)
const elevation=[
  [-1700,48],[-200,68],[0,62],[181,55],[530,61],[1130,85],[1600,67],[2270,34],[2690,25],[2970,39],[3500,20],[4040,38],
  [4700,71],[4960,68],[5540,95],[5910,121],[6400,99],[6760,103],[7350,57],[7800,26],[8400,11],[8750,24],[9170,29],[9610,18],[10106,36],[10740,62],[11060,65],[11450,88],[11720,79],[12410,117],
  [13190,174],[13600,185],[14180,217],[14600,198],[15500,267],[15940,289],[16380,322],[16700,338],
  [17440,354],[18000,326],[18300,301],[18880,278],[19400,242],[19770,214],[20100,222],[20600,184],
  [21030,163],[21440,135],[22040,119],[22540,83],[23010,75],[23400,47],[23870,58],[24180,65],[25700,72]
]
function sampleSpline(points,d,i){
  const [a,y]=points[i], [b,t]=points[i+1], [c,r]=points[Math.max(0,i-1)], [e,q]=points[Math.min(i+2,points.length-1)]
  const f=(d-a)/(b-a)
  const m0=(t-r)*(b-a)/(b-c),m1=(q-y)*(b-a)/(e-a)
  return mix(y,t,f*f*(3-2*f))+f*(1-f)*((1-f)*m0-f*m1)
}
const initHeading=[[-1700,0],[-440,-.16],[-189,.31],[-76,-.028],[-12,-.009],[5,.007],[73,.395],[105,.48],[190,-.281],[235,-.336],[317,.385],[376,.416],[468,-.174],[552,-.465],[661,.199],[721,.192],[851,-.354],[999,-.196]]
function buildPath(){
  const nodes=initHeading.slice()
  const rng=random(0xd66e21)
  let d=999,a=-.196
  while(d<LENGTH+pad+20){
    const sec=stageAt(d)
    const twist=[.9,.93,.84,1.04,1.16,.90][sec]
    const b=rng()>.73?a*.48+(rng()-.5)*.51:-Math.sign(a||1)*(.15+rng()*.57)*twist
    const span=Math.max(Math.abs(a-b)*[118,107,132,100,86,111][sec],(74+rng()**2*125)/twist)
    d+=span
    nodes.push([d,b]);a=b
    if(rng()<.21){
      d+=28+26*rng()
      a*=.945; nodes.push([d,a])
    }
  }
  let gi=0,hi=0
  for(let i=0;i<size;i++){
    const d=i-pad
    while(d>nodes[gi+1][0])gi++
    while(d>elevation[hi+1][0])hi++
    A[i]=sampleSpline(nodes,d,gi)
    let rise=0
    for(const turn of switchbacks){
      rise+=turn.rise*Math.sin(Math.PI*smooth(turn.start,turn.end,d))
      A[i]+=turn.side*Math.PI*smooth(turn.start,turn.end,d)
    }
    Y[i]=sampleSpline(elevation,d,hi)+1.55*Math.sin(.019*d+.16)+.8*Math.sin(.0083*d+.51)+.117*Math.sin(d*.047)+rise
  }
  for(let i=1;i<size;i++){
    const theta=(A[i-1]+A[i])*.5
    const len=Math.sqrt(1-(Y[i]-Y[i-1])**2)
    X[i]=X[i-1]+Math.sin(theta)*len
    Z[i]=Z[i-1]-Math.cos(theta)*len
  }
  for(let i=1;i<size-1;i++){
    S[i]=(Y[i+1]-Y[i-1])*.5
    K[i]=(A[i+1]-A[i-1])*.5
    B[i]=clamp((A[Math.min(size-1,i+15)]-A[Math.max(0,i-15)])*-.114,-.065,.065)
  }
  const ox=X[pad],oz=Z[pad]
  for(let i=0;i<size;i++){X[i]-=ox;Z[i]-=oz}
}
buildPath()
const get=(data,d)=>{const a=clamp(d+pad,1,size-3),i=Math.floor(a);return mix(data[i],data[i+1],a-i)}
function circuitSample(d){
  const {samples,metadata}=loadedCircuit
  const length=metadata.lengthMeters
  const station=((d%length)+length)%length
  let lo=0,hi=samples.length-1
  while(lo<hi){
    const mid=(lo+hi+1)>>1
    if(samples[mid].s<=station)lo=mid
    else hi=mid-1
  }
  const a=samples[lo],b=samples[lo+1]||samples[0]
  const next=lo+1<samples.length?b.s:length
  const span=next-a.s
  const t=span>0?clamp((station-a.s)/span,0,1):0
  return {a,b,t}
}
function circuitHeading(d){
  const {a,b,t}=circuitSample(d)
  const x=mix(a.t[0],b.t[0],t),z=mix(a.t[2],b.t[2],t)
  return Math.atan2(x,-z)
}
function circuitSurfaceHeight(a,b,t,l){
  const profileA=a.yProf,profileB=b.yProf
  const offsets=loadedCircuit.metadata.latProfileOffsets||[-12,-8,-5,-2.5,0,2.5,5,8,12]
  const at=clamp(l,offsets[0],offsets[offsets.length-1])
  let i=0
  while(i<offsets.length-2&&at>offsets[i+1])i++
  const f=clamp((at-offsets[i])/(offsets[i+1]-offsets[i]),0,1)
  const y0=mix(profileA[i],profileB[i],t),y1=mix(profileA[i+1],profileB[i+1],t)
  const edge=mix(y0,y1,f)
  const bank=mix(a.b,b.b,t)
  return edge+(l-at)*bank
}
export const heading=d=>loadedCircuit?circuitHeading(d):get(A,d)
export const grade=(d,l=0)=>{
  if(loadedCircuit){
    const {a,b,t}=circuitSample(d)
    const x=mix(a.t[0],b.t[0],t),y=mix(a.t[1],b.t[1],t),z=mix(a.t[2],b.t[2],t)
    return y/Math.max(.001,Math.hypot(x,z))
  }
  return get(S,d)+(shortcutDepth(d+1,l)-shortcutDepth(d-1,l))*.5
}
export const altitude=d=>{
  if(!loadedCircuit)return get(Y,d)
  const {a,b,t}=circuitSample(d)
  return mix(a.p[1],b.p[1],t)
}
export const curve=d=>{
  if(!loadedCircuit)return get(K,d)
  const a=heading(d-1),b=heading(d+1)
  return Math.atan2(Math.sin(b-a),Math.cos(b-a))*.5
}
export const bank=d=>{
  if(!loadedCircuit)return get(B,d)
  const {a,b,t}=circuitSample(d)
  return mix(a.b,b.b,t)
}
export function roadPoint(d,l=0,h=0,target=new Vector3()){
  if(loadedCircuit){
    const {a,b,t}=circuitSample(d)
    const tx=mix(a.t[0],b.t[0],t),tz=mix(a.t[2],b.t[2],t)
    const length=Math.max(.001,Math.hypot(tx,tz))
    const px=mix(a.p[0],b.p[0],t),pz=mix(a.p[2],b.p[2],t)
    return target.set(px-l*tz/length,circuitSurfaceHeight(a,b,t,l)+h,pz+l*tx/length)
  }
  const a=heading(d)
  return target.set(get(X,d)+l*Math.cos(a),get(Y,d)+h+l*bank(d)-shortcutDepth(d,l),get(Z,d)+l*Math.sin(a))
}
export function racingLinePoint(d,h=0,target=new Vector3()){
  return roadPoint(d,circuitRacingOffset(d),h,target)
}
export function circuitGrassOrRunoff(d,l){
  if(!loadedCircuit)return null
  const metadata=loadedCircuit.metadata
  const parsed=typeof metadata.widthMeters==='string'?metadata.widthMeters.match(/([\d.]+)/)?.[1]:metadata.widthMeters
  const roadWidth=Number(parsed)||10.5
  if(Math.abs(l)>roadWidth*.5+.45)return {grass:true,runoff:true,roadWidth}
  return null
}
export function direction(d,target=new Vector3()){
  const a=heading(d)
  return target.set(Math.sin(a),grade(d),-Math.cos(a)).normalize()
}
export function sidePoint(d,l,h=0,target=new Vector3()){
  const limited=clamp(l,-32,32)
  roadPoint(d,limited,h,target)
  target.x+=l-limited
  return target
}
export const creekExtent=d=>blend(d,creeks,31)
export const creekWidth=d=>10.84+1.38*noise(d*.034,932)+.516*noise(d*.093,388)
// Sample the longitudinal profile through a monotone warp. Closely
// spaced contours form little pools and rapids without reversing the flow.
export const creekHead=d=>altitude(d+1.538*Math.sin(.45*d)+.171*Math.sin(1.34*d))-.388+bank(d)*5.25
// Uneven banks left by the plough. Their height also controls the snow
// coverage in the ground material. Keep the kerbs and bridge joints clear.
export function drift(d,l){
  if(loadedCircuit)return 0
  if(d<16732||d>18344)return 0
  const width=Math.abs(l)
  if(width<4.53||width>8.38)return 0
  const verge=smooth(4.53,5.25,width)*(1-smooth(5.41,8.38,width))
  const line=smooth(16732,16926,d)*(1-smooth(17980,18344,d))*(1-blend(d,bridges,35))
  const pile=noise(d*.056,Math.sign(l)*8+.047*width)+.313*noise(d*.311,l*.651)
  return (.023+.287*smooth(-.223,.794,pile))*line*verge
}
export function terrainHeight(d,l){
  if(loadedCircuit){
    const side=Math.sign(l)||1
    if(Math.abs(l)<=4.65)return roadPoint(d,l).y-.16
    const edge=roadPoint(d,side*4.65).y-.16
    const outside=Math.abs(l)-4.65
    return edge+2.8*Math.sin(d*.0017+l*.018)+noise(d*.004,l*.012)*3.2-Math.min(12,outside*.025)
  }
  if(l< -32){
    // Continue the road section down to the actual water level. The old
    // profile resumed climbing offshore and was cut off at a constant
    // offset, leaving angular yellow wedges across the mouth of a bay.
    if(l<=-166)return -7
    const edge=terrainHeight(d,-32)
    if(edge<0)return -7
    const wood=blend(d,forests,76)
    const broad=noise(d*.0082,62.59),bay=noise(d*.021,19.36)
    const span=clamp(7+Math.pow(edge,.863)*1.32+wood*18+broad*18+bay*9,13,142)
    const x=-l-32
    const along=noise(d*.052,x*.039)+.47*noise(d*.119,x*.092)
    const f=(x+smooth(0,22,x)*(along*4.32+2.35*noise(d*.155,x*.182)))/span
    const rough=(3.47*along+7.82*broad+4.31*bay+2.64*noise(d*.029,x*.031))*smooth(0,13,x)
    // Shadowed ribs alternate with lower coves. Even in heavily wooded
    // areas the outermost points meet the lake on an irregular contour.
    const rib=1.-Math.abs(noise(.034*d+x*.006,x*.032))
    // Vertical curtains at the end of a gallery used to read as straight
    // triangular ramps across the lake. Interleave a short crest, steeper
    // joint faces and a longer foot of loose stone. The surface still
    // shares its first point with the regularly spaced verge survey.
    const cap=smooth(47,108,edge)
    const fault=noise(d*.031+x*.014,104.31+x*.022)
    const offset=.107*cap*fault+.041*noise(d*.137,x*.053)
    const front=f+offset*smooth(0,.26,f)
    const scar=.221*smooth(-.04,.261,front)+.493*smooth(.192,.424,front)+
               .213*smooth(.373,.767,front)+.073*smooth(.61,.931,front)
    const fall=mix(f,scar,.802*cap*smooth(0,7,x))
    const fluting=(rib-.558)*6.7+noise(d*.162,x*.263)*2.61
    const base=rough*(1.-smooth(.78,1.08,f))
    const shoulder=smooth(0,.157,f)*(1.-smooth(.54,1.,f))
    const y0=edge*(1.-fall)+base+shoulder*(rib*7.9-6.+cap*fluting*1.72)
    return mix(clamp(y0,-7,Math.max(6,edge+3)), -7, smooth(107,134,x))
  }
  const a=Math.max(0,Math.abs(l)-PAVE)
  const rocky=(noise(d/21,l/9)+.55*noise(d/7,l/3)+.2*noise(d/2,l/1.26))*Math.min(3.1,.07+a*.128)
  const viaduct=blend(d,bridges,24)
  const village=blend(d,towns,32)
  const wood=blend(d,forests,76)
  const cliff=blend(d,tunnels,35)
  const gradeBias=bank(d)*clamp(l,-32,32)
  let height
  if(l>0){
    const strength=.87+.31*Math.cos(d*.021)+.56*noise(d/83,15)
    height=.043+Math.max(0,a-.95)*(.78+.36*strength)*Math.max(.16,strength)
    height+=rocky+.14*noise(d*.24,l*.2)
    height+=smooth(.6,10,a)*cliff*11.6
    height=mix(height,Math.max(0,a-14)*1.07+.01+rocky*.16,village)
    if(d>3686&&d<5296&&l<21){
      const ext=creekExtent(d)
      if(ext>0){
        const end=creekWidth(d)
        const channel=smooth(5.03,6.55,l)*(1-smooth(end-1.62,end+.57,l))
        const flood=creekHead(d)-altitude(d)-gradeBias-.44+rocky*.212
        const rise=.113+Math.max(0,l-end)*(.87+strength*.722)+rocky*.678
        const slope=mix(rise,height,smooth(end+2.35,20.,l))
        height=mix(height,mix(slope,flood,channel),ext*smooth(4.93,5.51,l))
      }
    }
  }else{
    const slope=1.09+.35*noise(d*.009,52)
    height=.01-Math.max(0,a-1.11)*slope+rocky
    height=mix(height,Math.max(0,a-1.32)*(.35+noise(d*.019,42)*.32)+rocky*1.29,wood*.98)
    height=mix(height,.01+rocky*.11-Math.max(0,a-14)*1.17,village*.78)
    height=mix(height,Math.max(0,a-.33)*1.41+rocky+11*smooth(.8,8,a),cliff)
  }
  const y=altitude(d)+gradeBias-.038+smooth(0,.84,a)*height+drift(d,l)
  // The cut under a bridge is full width beneath the deck. Farther
  // out, gullies meet it at oblique angles. Keep the abutments fixed.
  const west=smooth(10,32,-l)
  let notch=viaduct
  if(west&&ranges(d,bridges,56)){
    const swale=blend(d,bridges,39+12*noise(d*.038,l*.147))
    notch=mix(viaduct,swale,west)
  }
  let final=mix(y,Math.min(-3,y-51),notch)
  if(l>25){
    const p=sidePoint(d,l)
    const n=noise(p.x*.006,p.z*.006)
    const far=altitude(d)+10+Math.min(126,l*.433)*(.68+.56*n)+noise(d*.019,l*.052)*6
    final=mix(final,far,smooth(25,84,l))
  }
  if(l< -29)final-=(-(l+29)/54)*Math.max(0,final+5)*.81
  if(l*underpass.side>PAVE+.05){
    const entry=1-smooth(underpass.start-16,underpass.start+42,d)
    const exit=smooth(underpass.end-42,underpass.end+16,d)
    const portal=Math.max(entry,exit)*smooth(PAVE+.05,PAVE+.65,l*underpass.side)
    if(portal)final=Math.min(final,roadPoint(d,l).y+3.45)
  }
  return final
}
export function groundPoint(d,l,h=0){
  const v=sidePoint(d,l);v.y=terrainHeight(d,l)+h
  return v
}
export function tunnelShade(d,l=0){
  const m=ranges(d,tunnels,9)
  const road=m?smooth(-7,9,Math.min(d-m[0],m[1]-d)):0
  const under=d>=underpass.start&&d<=underpass.end&&l*underpass.side>PAVE+.05?
    smooth(underpass.start+4,underpass.start+24,d)*
    (1-smooth(underpass.end-24,underpass.end-4,d))*
    smooth(PAVE+.05,PAVE+.65,l*underpass.side):0
  return Math.max(road,under)
}
