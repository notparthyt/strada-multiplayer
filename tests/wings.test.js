import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from 'three'
import {loadWings} from '../src/wings.js'
import {loadFunivia} from '../src/funivia.js'
import {roadPoint,heading,terrainHeight} from '../src/route.js'

const original=globalThis.fetch
globalThis.fetch=async p=>new Response(await readFile(new URL('../public/'+p,import.meta.url)))
const flock=await loadWings({}),lift=await loadFunivia({})
globalThis.fetch=original
lift.root.updateMatrixWorld()
const matrix=new T.Matrix4(),p=new T.Vector3(),v=new T.Vector3(),prev=new T.Vector3()
const batches=flock.root.children

test('Packed plumage retains the fixed torso and fully weighted bilateral wings',()=>{
  for(const bird of batches){
    const g=bird.geometry
    assert.ok(g.index.count>2400)
    const {position,plumage,normal}=g.attributes
    let body=0,left=0,right=0
    for(let i=0;i<position.count;i++){
      const tag=plumage.getW(i)
      assert([0,1].includes(tag))
      assert(Math.abs(v.fromBufferAttribute(normal,i).length()-1)<.001)
      if(!tag)body++
      else if(position.getX(i)<0)left++
      else right++
    }
    assert(left===right&&left>195&&body>155)
  }
})
test('Lift, bank and wing pose are deterministic across frame rates and route jumps',()=>{
  for(const d of [0,800,3030,8600,16800,17585,19728,23993]){
    flock.update(d,11)
    assert(batches.some(b=>b.count))
    const snapshot=batches.map(b=>b.instanceMatrix.array.slice(0,b.count*16))
    for(let i=0;i<134;i++)flock.update(23999-d,i*.038)
    flock.update(d,11)
    for(const [j,batch] of batches.entries()){
      assert.deepEqual(batch.instanceMatrix.array.slice(0,batch.count*16),snapshot[j])
      for(let i=0;i<batch.count;i++){
        batch.getMatrixAt(i,matrix)
        const e=matrix.elements
        assert(Math.abs(e[3])<.63&&Math.abs(e[7])<.68)
        e[3]=e[7]=0
        if(matrix.determinant()<.98)continue
        const backward=v.setFromMatrixColumn(matrix,2)
        prev.setFromMatrixPosition(matrix)
        flock.update(d,11.02)
        batch.getMatrixAt(i,matrix)
        p.setFromMatrixPosition(matrix).sub(prev)
        assert(p.length()>.10&&p.length()<.32)
        assert(p.normalize().dot(backward)<-.999)
        flock.update(d,11)
      }
    }
  }
})
test('Flight envelopes clear the road, the hillside and the gondola line',()=>{
  let minRoad=Infinity,minEarth=Infinity,minLift=Infinity,seen=0,maxCount=0
  const inverse=lift.root.matrixWorld.clone().invert()
  const extent=new T.Box3().setFromBufferAttribute(lift.root.children.find(o=>o.name.endsWith('rope')).geometry.attributes.position)
  extent.min.y-=5
  extent.expandByScalar(2.5)
  const temp=new T.Vector3()
  for(let d=0;d<=24000;d+=320){
    for(let frame=0;frame<156;frame++){
      flock.update(d,frame*.247)
      for(const batch of batches){
        maxCount=Math.max(maxCount,batch.count)
        for(let i=0;i<batch.count;i++){
          batch.getMatrixAt(i,matrix)
          p.setFromMatrixPosition(matrix)
          minLift=Math.min(minLift,extent.distanceToPoint(v.copy(p).applyMatrix4(inverse)))
          let k=d,best=Infinity
          for(let q=Math.max(0,d-430);q<=Math.min(24000,d+430);q+=10){
            const r=roadPoint(q,0,0,temp),distance=(p.x-r.x)**2+(p.z-r.z)**2
            if(distance<best){best=distance;k=q}
          }
          for(let q=Math.max(0,k-10);q<=Math.min(24000,k+10);q++){
            const r=roadPoint(q,0,0,temp),distance=(p.x-r.x)**2+(p.z-r.z)**2
            if(distance<best){best=distance;k=q}
          }
          const center=roadPoint(k,0,0,temp),a=heading(k),dx=p.x-center.x,dz=p.z-center.z
          const l=dx*Math.cos(a)+dz*Math.sin(a)
          const vertical=p.y-roadPoint(k,l,0,temp).y
          minRoad=Math.min(minRoad,Math.max(Math.abs(l),vertical*14/11))
          minEarth=Math.min(minEarth,p.y-terrainHeight(k,l))
          seen++
        }
      }
    }
  }
  assert(maxCount<=12)
  assert(seen>10000)
  assert(minLift>9,'gondola gap '+minLift)
  assert(minRoad>14,'offset '+minRoad)
  assert(minEarth>11,'ground gap '+minEarth)
})
