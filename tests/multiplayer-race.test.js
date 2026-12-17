import test from 'node:test'
import assert from 'node:assert/strict'
import {Duo} from '../src/duo.js'
import {raceResult} from '../src/classification.js'
import {RoadPair} from '../src/road-pair.js'

test('Multiplayer standings rank live checkpoints and preserve finish order',()=>{
  const pair=new RoadPair(0)
  pair.race=true
  const state={pair,carId:0,d:1200,finished:false,race:null}
  const app={state,prefs:{paints:[0,1,2]},menu:{page:''}}
  const duo=Object.create(Duo.prototype)
  duo.app=app
  duo.link={seat:0,members:Array.from({length:12},(_,i)=>i),setup:{sector:0},start:100000,clock:110000}
  duo.finishTimes=new Map()
  duo.raceOrderKey=''
  for(let seat=1;seat<12;seat++){
    const remote=pair.addPeer(seat).peer
    Object.assign(remote,{active:true,id:seat%3,tint:seat%8,d:seat*100,finished:false})
  }
  duo.updateRace()
  assert.equal(state.race.elapsed,10)
  assert.equal(state.race.place,1)
  assert.equal(state.race.total,12)
  pair.peers.get(11).peer.d=1800
  duo.updateRace()
  assert.equal(state.race.order[0].seat,11)
  pair.peers.get(11).peer.finished=true
  duo.link.clock=112000
  duo.updateRace()
  state.finished=true
  duo.link.clock=113000
  duo.updateRace()
  assert.equal(state.race.place,2)
  assert.match(raceResult(state),/2nd place/)
  assert.match(raceResult({...state,race:{...state.race,place:12}}),/12th place/)
})

test('The host lobby exposes a free-drive/race mode switch before creating a room',async()=>{
  const previous=globalThis.document
  globalThis.document={getElementById:()=>null}
  try{
    const duo=Object.create(Duo.prototype)
    Object.assign(duo,{
      app:{state:{carId:0},menu:{page:''}},online:true,link:null,busy:false,
      host:'host-ticket',saved:false,joinForm:false,raceMode:false,sector:0,
      notice:'',replace:false,confirmForget:false
    })
    const adjust=(id,label,value)=>'<button data-action="'+id+'">'+label+': '+value+'</button>'
    assert.match(duo.markup(adjust),/duo-race/)
    assert.match(duo.markup(adjust),/Free drive/)
    await duo.act('race',1)
    assert.match(duo.markup(adjust),/Point-to-point race/)
  }finally{
    if(previous===undefined)delete globalThis.document
    else globalThis.document=previous
  }
})
