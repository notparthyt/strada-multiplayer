import test from 'node:test'
import assert from 'node:assert/strict'
import {bridges,extraLaneWidth,grade,PAVE,roadPoint,shortcutDepth,switchbacks,tunnels,underpass} from '../src/route.js'
import {roadData} from '../src/road.js'
import {roadWidth} from '../src/contact.js'

test('Passo delle Aquile has eight alternating hairpins and two widened sections',()=>{
  assert.equal(switchbacks.length,8)
  for(let i=0;i<switchbacks.length;i++){
    const turn=switchbacks[i]
    assert.equal(turn.end-turn.start,150)
    if(i)assert.notEqual(turn.side,switchbacks[i-1].side)
    for(const [a,b] of [...tunnels,...bridges]){
      assert.ok(turn.end+18<a||turn.start-18>b,'Turn overlaps a surveyed tunnel or bridge')
    }
  }
  for(const i of [0,4]){
    const d=(switchbacks[i].start+switchbacks[i].end)/2
    assert.equal(extraLaneWidth(d,1),3.35)
    assert.ok(roadWidth(d,1)>7.7)
  }
  for(const i of [1,2,3,5,6,7]){
    const d=(switchbacks[i].start+switchbacks[i].end)/2
    assert.equal(extraLaneWidth(d,1),0)
  }
})

test('The lowered inside lane has its own grade and a continuous tunnel roof',()=>{
  const d=(underpass.start+underpass.end)/2,l=PAVE+.8
  assert.ok(shortcutDepth(d,l)>7.7)
  assert.ok(roadPoint(d,0).y-roadPoint(d,l).y>7.5)
  assert.ok(Number.isFinite(grade(d,l)))
  const rows=roadData(underpass.start-40)
  const main=rows.find(row=>row.name==='road').packet
  const lane=rows.find(row=>row.name==='shortcut').packet
  assert.ok(main.position.every(Number.isFinite))
  assert.ok(lane.position.every(Number.isFinite))
  assert.ok(Math.max(...lane.uv.filter((_,i)=>i%2===0))>7.8)
})
