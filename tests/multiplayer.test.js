import test from 'node:test'
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {exchangeMulti} from '../server/multiplayer.js'
import {previewDatabase,randomKey,sha} from '../tools/drive-preview.mjs'
import {newRoom,newTicket} from '../src/private-link.js'

function scene(t){
  const {db,host,env}=previewDatabase()
  t.after(()=>db.close())
  env.MULTIPLAYER_ORIGIN='https://pages.example'
  let now=1800000000000
  const code=newRoom(),room=sha('multi-room/1/'+code)
  const key=newTicket(),setup={sector:5,sky:2,weather:3,car:1,race:false}
  const create={code,key,room,seat:0,host,op:'create',setup}
  const send=async(data,requestOrigin='https://api.example')=>{
    const response=await exchangeMulti(new Request('https://api.example/api/drive12',{
      method:'POST',headers:{'Content-Type':'application/json',Origin:requestOrigin},
      body:JSON.stringify(data)
    }),env,now)
    return {status:response.status,headers:response.headers,...await response.json()}
  }
  return {db,env,host,code,room,key,setup,create,send,clock:()=>now,advance:ms=>now+=ms}
}

test('Twelve seats are assigned once; the thirteenth player is rejected',async t=>{
  const {create,send,code,room,key,setup,host}=scene(t)
  const opened=await send(create)
  assert.equal(opened.status,200)
  assert.deepEqual(opened.setup,setup)
  assert.equal((await send(create)).status,200,'a retried create reuses its authenticated host seat')
  assert.equal((await send({...create,key:newTicket()})).status,409)
  const guests=[]
  for(let i=1;i<=11;i++){
    const identity={code,key:newTicket(),op:'join'}
    const guest=await send(identity)
    assert.equal(guest.status,200)
    assert.equal(guest.seat,i)
    assert.deepEqual(guest.setup,setup)
    guests.push({...identity,room,seat:guest.seat})
  }
  assert.equal((await send({code,key:newTicket(),op:'join'})).error,'full')
  const roster=await send({code,key,room,seat:0,op:'sync'})
  assert.deepEqual(roster.members,[0,1,2,3,4,5,6,7,8,9,10,11])
  assert.equal((await send({code:guests[0].code,key:guests[0].key,op:'join'})).seat,1,
    'same seat credentials can retry a lost join response')
  assert.equal((await send({...guests[0],key:newTicket(),op:'sync'})).status,403)
  assert.equal((await send({...create,host:randomKey()})).status,403)
  assert.equal((await send({...create,room:sha('wrong-room')})).status,400)
  assert.ok(host)
})

test('Race mode is shared with every member and older setup payloads default to free drive',async t=>{
  const legacy=scene(t)
  const oldSetup={sector:0,sky:0,weather:0,car:0}
  assert.equal((await legacy.send({...legacy.create,setup:oldSetup})).setup.race,false)
  const {create,send,code,room,key}=scene(t)
  const raceSetup={...create.setup,race:true}
  const host={...create,setup:raceSetup}
  assert.equal((await send(host)).setup.race,true)
  const guest={code,key:newTicket(),op:'join'}
  const joined=await send(guest)
  assert.equal(joined.setup.race,true)
  const synced=await send({...host,room,op:'sync'})
  assert.equal(synced.setup.race,true)
  assert.equal((await send({...create,setup:{sector:0,sky:0,weather:0,car:0,race:'yes'}})).status,400)
})

test('Only active room members can start; start and encrypted peer signals are relayed',async t=>{
  const {create,send,code,room,key,clock}=scene(t)
  await send(create)
  const guest={code,key:newTicket(),op:'join'}
  const joined=await send(guest)
  const seat={...guest,room,seat:joined.seat}
  assert.equal((await send({...create,op:'start'})).start,clock()+4700)
  const signal={to:seat.seat,id:newTicket(),payload:'QUJDRA=='}
  const hostSync=await send({...create,room,op:'sync',signal})
  assert.deepEqual(hostSync.members,[0,1])
  const received=await send({...seat,op:'sync'})
  assert.deepEqual(received.signals,[{fromSeat:0,id:signal.id,payload:signal.payload}])
  assert.deepEqual((await send({...seat,op:'sync'})).signals,[])
  assert.equal((await send({...seat,op:'start'})).status,403)
  assert.equal((await send({...create,room,op:'close'})).status,200)
  assert.equal((await send({...seat,op:'sync'})).status,403)
})

test('Host can return a started room to its lobby so more players can join',async t=>{
  const {create,send,code,room,key,clock}=scene(t)
  await send(create)
  const guest={code,key:newTicket(),op:'join'}
  const joined=await send(guest)
  const seat={...guest,room,seat:joined.seat}
  await send({...create,op:'start'})
  assert.equal((await send({...seat,op:'lobby'})).status,403)
  const lobby=await send({...create,room,op:'lobby'})
  assert.equal(lobby.status,200)
  assert.equal(lobby.start,0)
  assert.equal(lobby.expires,clock()+15*60*1000)
  const next=await send({code,key:newTicket(),op:'join'})
  assert.equal(next.status,200)
  assert.equal(next.seat,2)
})

test('CORS is limited to the configured Pages origin and membership expires',async t=>{
  const {create,send,code,key,room,advance}=scene(t)
  assert.equal((await send(create,'https://attacker.example')).status,403)
  assert.equal((await send(create)).status,200)
  const guest={code,key:newTicket(),op:'join'}
  const joined=await send(guest)
  advance(46000)
  assert.deepEqual((await send({code,key,room,seat:0,op:'sync'})).members,[0])
  assert.equal((await send({...guest,op:'join'})).seat,1)
  assert.equal((await send({...guest,room,seat:joined.seat,op:'sync'},'https://attacker.example')).status,403)
})

test('Baton credentials are signed server-side and issued only to active room members',async t=>{
  const {env,create,send,code,room,clock}=scene(t)
  await send(create)
  const key=newTicket()
  const joined=await send({code,key,op:'join'})
  const member={code,key,room,seat:joined.seat}
  env.BATON_PROJECT='p_test.1'
  env.BATON_TURN_SECRET='server-only-test-secret'
  const result=await send({...member,op:'turn'})
  assert.equal(result.status,200)
  const [server]=result.iceServers
  assert.deepEqual(server.urls,[
    'stun:global.turn.getbaton.io:3478',
    'turn:global.turn.getbaton.io:3478?transport=udp',
    'turn:global.turn.getbaton.io:3478?transport=tcp',
    'turns:global.turn.getbaton.io:443?transport=tcp'
  ])
  const expiry=Math.floor(clock()/1000)+24*60*60
  assert.ok(server.username.startsWith(expiry+':p_test.1:'))
  assert.equal(server.credential,createHmac('sha1',env.BATON_TURN_SECRET)
    .update(server.username).digest('base64'))
  assert.equal(result.expiresAt,new Date(expiry*1000).toISOString())
  assert.equal(JSON.stringify(result).includes(env.BATON_TURN_SECRET),false)
  assert.equal((await send({...member,key:newTicket(),op:'turn'})).status,403)
})

test('Baton credential issuance is rate-limited per seat and resets each minute',async t=>{
  const {env,create,send,code,room,key,advance}=scene(t)
  await send(create)
  const member={code,key,room,seat:0,op:'turn'}
  env.BATON_PROJECT='p_test.1'
  env.BATON_TURN_SECRET='server-only-test-secret'
  for(let i=0;i<24;i++)assert.equal((await send(member)).status,200)
  const limited=await send(member)
  assert.equal(limited.status,429)
  assert.equal(limited.headers.get('Retry-After'),'60')
  advance(60*1000)
  assert.equal((await send({...member,op:'sync'})).status,200)
  assert.equal((await send(member)).status,200)
})

test('Baton TURN reports an explicit unconfigured state',async t=>{
  const {create,send,code,room,key}=scene(t)
  await send(create)
  const result=await send({code,key,room,seat:0,op:'turn'})
  assert.equal(result.status,503)
  assert.deepEqual(result.error,'turn_unconfigured')
})

test('Expired invitations are inaccessible and their room records are removed',async t=>{
  const {db,create,send,code,key,room,advance}=scene(t)
  await send(create)
  advance(16*60*1000)
  assert.equal((await send({code,key,room,seat:0,op:'sync'})).status,403)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM multi_drive').get().n,0)
})

test('Request validation rejects invalid seats, signals, setup and oversized bodies',async t=>{
  const {create,send,code,room,key}=scene(t)
  assert.equal((await send({...create,setup:{sector:9,sky:0,weather:0,car:0}})).status,400)
  await send(create)
  const guest={code,key:newTicket(),op:'join'}
  const joined=await send(guest)
  const seat={...guest,room,seat:joined.seat}
  for(const signal of [
    {to:1,id:newTicket(),payload:'not base64!'},
    {to:12,id:newTicket(),payload:'QUJD'},
    {to:2,id:newTicket(),payload:'QUJD'},
    {to:0,id:'bad',payload:'QUJD'},
    {to:0,id:newTicket(),payload:'A'.repeat(10000)}
  ])assert.equal((await send({...seat,op:'sync',signal})).status,400)
  assert.equal((await send({...seat,seat:12,op:'sync'})).status,400)
})
