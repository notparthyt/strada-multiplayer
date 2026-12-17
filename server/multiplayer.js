const invitation=15*60*1000, gap=45000, duration=2*60*60*1000, maxPlayers=12
const hashPattern=/^[0-9a-f]{64}$/
const tokenPattern=/^[A-Za-z0-9_-]{43}$/
const codePattern=/^[A-HJ-NP-Z2-9]{12}$/
const signalPattern=/^[A-Za-z0-9+/=]+$/
const batonProjectPattern=/^p_[A-Za-z0-9_-]+\.\d+$/
const batonHostPattern=/^[A-Za-z0-9.-]+$/
const turnWindow=60*1000,turnRequests=24,turnTtl=24*60*60
const validHash=s=>typeof s==='string'&&hashPattern.test(s)
const validToken=s=>typeof s==='string'&&tokenPattern.test(s)
const allowed=(s,n)=>Number.isInteger(s)&&s>=0&&s<n
const utf=new TextEncoder()
async function digest(key){
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',utf.encode(key)))
  let t=''
  for(const n of hash)t+=n.toString(16).padStart(2,'0')
  return t
}
function validSetup(s){
  return !!s&&allowed(s.sector,6)&&allowed(s.sky,3)&&allowed(s.weather,4)&&allowed(s.car,3)&&
    (s.race===undefined||typeof s.race==='boolean')
}
const json=(obj,status=200,origin='',extra={})=>new Response(JSON.stringify(obj),{
  status,headers:{'Content-Type':'application/json;charset=utf-8','Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    ...(origin?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
      'Access-Control-Allow-Headers':'Content-Type','Vary':'Origin'}:{}),...extra}
})
const deny=(origin)=>json({error:'closed'},403,origin)
const bad=(origin)=>json({error:'request'},400,origin)
function batonConfig(env){
  const project=env.BATON_PROJECT,secret=env.BATON_TURN_SECRET
  const host=env.BATON_TURN_HOST||'global.turn.getbaton.io'
  if(typeof project!=='string'||!batonProjectPattern.test(project)||
    typeof secret!=='string'||!secret||!batonHostPattern.test(host))return null
  return {project,secret,host}
}
async function batonIceServers(config,room,seat,now){
  const expires=Math.floor(now/1000)+turnTtl
  const username=`${expires}:${config.project}:r${room.slice(0,12)}:s${seat}`
  const key=await crypto.subtle.importKey('raw',utf.encode(config.secret),
    {name:'HMAC',hash:'SHA-1'},false,['sign'])
  const signed=new Uint8Array(await crypto.subtle.sign('HMAC',key,utf.encode(username)))
  const credential=btoa(String.fromCharCode(...signed))
  const host=config.host
  return [{
    urls:[`stun:${host}:3478`,`turn:${host}:3478?transport=udp`,
      `turn:${host}:3478?transport=tcp`,`turns:${host}:443?transport=tcp`],
    username,credential
  }]
}
async function readBody(req){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||''))return
  const max=12288
  if(+req.headers.get('Content-Length')>max||!req.body)return
  const reader=req.body.getReader(),bytes=new Uint8Array(max)
  let n=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if(value.length>max-n){await reader.cancel();return}
    bytes.set(value,n);n+=value.length
  }
  return JSON.parse(new TextDecoder().decode(bytes.subarray(0,n)))
}
function corsOrigin(req,env){
  const origin=req.headers.get('Origin')
  if(!origin)return ''
  if(origin===new URL(req.url).origin)return origin
  return origin===env.MULTIPLAYER_ORIGIN?origin:null
}
async function body(req){
  try{return await readBody(req)}catch{return null}
}
async function route(req,env,now){
  const origin=corsOrigin(req,env)
  if(origin===null||req.headers.get('Sec-Fetch-Site')==='cross-site'&&!origin)return deny('')
  if(req.method==='OPTIONS'){
    if(!origin)return deny('')
    return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,
      'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type',
      'Access-Control-Max-Age':'600','Vary':'Origin'}})
  }
  if(req.method!=='POST')return json({error:'method'},405,origin)
  if(!env.DB||!validHash(env.STRADA_HOST_SHA256))return json({error:'offline'},503,origin)
  const msg=await body(req)
  if(!msg||!codePattern.test(msg.code||'')||!validToken(msg.key))return bad(origin)
  const room=await digest('multi-room/1/'+msg.code)
  if(msg.room!==undefined&&(!validHash(msg.room)||msg.room!==room))return bad(origin)
  const memberKey=await digest('multi-seat/1/'+msg.key)
  const db=env.DB
  const first=(sql,...args)=>db.prepare(sql).bind(...args).first()
  const run=(sql,...args)=>db.prepare(sql).bind(...args).run()
  const all=async(sql,...args)=>{
    const result=await db.prepare(sql).bind(...args).all()
    return result.results||[]
  }
  await run(`DELETE FROM multi_drive
    WHERE (start_at=0 AND opened<?) OR (start_at>0 AND opened<?)`,now-invitation,now-duration)
  if(msg.op==='create'){
    if(msg.seat!==0||!validToken(msg.host)||await digest('host/'+msg.host)!==env.STRADA_HOST_SHA256)return deny(origin)
    if(!validSetup(msg.setup))return bad(origin)
    const setupData={
      sector:msg.setup.sector,weather:msg.setup.weather,sky:msg.setup.sky,car:msg.setup.car,
      race:msg.setup.race===true
    }
    const setup=JSON.stringify(setupData)
    const existing=await first('SELECT opened,start_at FROM multi_drive WHERE room=?',room)
    if(existing&&existing.opened>=now-(existing.start_at?duration:invitation)){
      const owner=await first('SELECT seat FROM multi_drive_member WHERE room=? AND seat=0 AND member_key=?',room,memberKey)
      if(!owner)return json({error:'busy'},409,origin)
      await run('UPDATE multi_drive_member SET seen=? WHERE room=? AND seat=0 AND member_key=?',now,room,memberKey)
      return reply(await first('SELECT setup,opened,start_at FROM multi_drive WHERE room=?',room),0,[0],now,origin)
    }
    if(existing)await run('DELETE FROM multi_drive WHERE room=?',room)
    await run('INSERT INTO multi_drive(room,setup,opened,start_at) VALUES (?,?,?,0)',room,setup,now)
    await run('INSERT INTO multi_drive_member(room,seat,member_key,seen) VALUES (?,0,?,?)',room,memberKey,now)
    return reply(await first('SELECT setup,opened,start_at FROM multi_drive WHERE room=?',room),0,[0],now,origin)
  }
  if(msg.op==='join'){
    if(msg.seat!==undefined)return bad(origin)
    const row=await first('SELECT setup,opened,start_at FROM multi_drive WHERE room=?',room)
    if(!row||row.opened<now-invitation||row.start_at)return deny(origin)
    const host=await first('SELECT seat FROM multi_drive_member WHERE room=? AND seat=0 AND seen>?',room,now-gap)
    if(!host)return deny(origin)
    await run('DELETE FROM multi_drive_member WHERE room=? AND seen<? AND seat<>0',room,now-gap)
    const mine=await first('SELECT seat FROM multi_drive_member WHERE room=? AND member_key=?',room,memberKey)
    let seat=mine?.seat
    if(seat===undefined){
      const inserted=await first(`WITH seats(seat) AS (VALUES(1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11)),
        chosen AS (SELECT seat FROM seats WHERE NOT EXISTS (
          SELECT 1 FROM multi_drive_member m WHERE m.room=? AND m.seat=seats.seat
        ) ORDER BY seat LIMIT 1)
        INSERT INTO multi_drive_member(room,seat,member_key,seen)
        SELECT ?,seat,?,? FROM chosen RETURNING seat`,room,room,memberKey,now)
      if(!inserted)return json({error:'full'},409,origin)
      seat=inserted.seat
    }else{
      await run('UPDATE multi_drive_member SET seen=? WHERE room=? AND seat=? AND member_key=?',now,room,seat,memberKey)
    }
    const members=await all('SELECT seat FROM multi_drive_member WHERE room=? AND seen>? ORDER BY seat',room,now-gap)
    return reply(row,seat,members.map(m=>m.seat),now,origin)
  }
  if(!allowed(msg.seat,maxPlayers)||!validHash(msg.room)||msg.room!==room)return bad(origin)
  const who=await first('SELECT member_key,seen FROM multi_drive_member WHERE room=? AND seat=? AND member_key=?',room,msg.seat,memberKey)
  if(!who)return deny(origin)
  const row=await first('SELECT setup,opened,start_at FROM multi_drive WHERE room=?',room)
  if(!row||row.start_at===0&&row.opened<now-invitation||row.opened<now-duration)return deny(origin)
  if(msg.op==='turn'){
    if(who.seen<=now-gap)return deny(origin)
    const config=batonConfig(env)
    if(!config)return json({error:'turn_unconfigured'},503,origin)
    const windowAt=Math.floor(now/turnWindow)
    const limited=await first(`INSERT INTO multi_drive_turn_rate(room,seat,window_at,requests)
      VALUES (?,?,?,1)
      ON CONFLICT(room,seat) DO UPDATE SET window_at=excluded.window_at,
        requests=CASE WHEN multi_drive_turn_rate.window_at=excluded.window_at
          THEN multi_drive_turn_rate.requests+1 ELSE 1 END
      WHERE multi_drive_turn_rate.window_at<>excluded.window_at
        OR multi_drive_turn_rate.requests<?
      RETURNING requests`,room,msg.seat,windowAt,turnRequests)
    if(!limited)return json({error:'rate_limited'},429,origin,{'Retry-After':'60'})
    await run('UPDATE multi_drive_member SET seen=? WHERE room=? AND seat=? AND member_key=?',
      now,room,msg.seat,memberKey)
    return json({iceServers:await batonIceServers(config,room,msg.seat,now),
      expiresAt:new Date((Math.floor(now/1000)+turnTtl)*1000).toISOString()},200,origin)
  }
  if(msg.op==='close'){
    if(msg.seat!==0)return deny(origin)
    await run('DELETE FROM multi_drive WHERE room=?',room)
    return json({closed:true},200,origin)
  }
  if(msg.op==='leave'){
    if(msg.seat===0)await run('DELETE FROM multi_drive WHERE room=?',room)
    else await run('DELETE FROM multi_drive_member WHERE room=? AND seat=? AND member_key=?',room,msg.seat,memberKey)
    return json({left:true},200,origin)
  }
  if(msg.op==='lobby'){
    if(msg.seat!==0)return deny(origin)
    await run('UPDATE multi_drive SET opened=?,start_at=0 WHERE room=?',now,room)
    await run('DELETE FROM multi_drive_signal WHERE room=?',room)
  }else if(msg.op==='start'){
    if(msg.seat!==0)return deny(origin)
    const count=await first('SELECT COUNT(*) AS n FROM multi_drive_member WHERE room=? AND seen>?',room,now-gap)
    if(!count||count.n<2)return json({error:'away'},409,origin)
    await run('UPDATE multi_drive SET start_at=CASE WHEN start_at=0 THEN ? ELSE start_at END WHERE room=?',now+4700,room)
  }else if(msg.op!=='sync')return bad(origin)
  if(msg.signal!==undefined){
    const s=msg.signal
    if(!s||!allowed(s.to,maxPlayers)||s.to===msg.seat||!validToken(s.id)||
      typeof s.payload!=='string'||s.payload.length>9728||!signalPattern.test(s.payload))return bad(origin)
    const recipient=await first('SELECT seat FROM multi_drive_member WHERE room=? AND seat=? AND seen>?',room,s.to,now-gap)
    if(!recipient)return bad(origin)
    await run(`INSERT INTO multi_drive_signal(room,from_seat,to_seat,id,payload) VALUES (?,?,?,?,?)
      ON CONFLICT(room,from_seat,to_seat) DO UPDATE SET id=excluded.id,payload=excluded.payload`,
      room,msg.seat,s.to,s.id,s.payload)
  }
  await run('UPDATE multi_drive_member SET seen=? WHERE room=? AND seat=? AND member_key=?',now,room,msg.seat,memberKey)
  await run('DELETE FROM multi_drive_member WHERE room=? AND seen<? AND seat<>0',room,now-gap)
  const members=await all('SELECT seat FROM multi_drive_member WHERE room=? AND seen>? ORDER BY seat',room,now-gap)
  const signals=await all('SELECT from_seat AS fromSeat,id,payload FROM multi_drive_signal WHERE room=? AND to_seat=?',room,msg.seat)
  if(signals.length)await run('DELETE FROM multi_drive_signal WHERE room=? AND to_seat=?',room,msg.seat)
  const latest=await first('SELECT setup,opened,start_at FROM multi_drive WHERE room=?',room)
  return json({now,start:latest.start_at,setup:JSON.parse(latest.setup),
    expires:latest.opened+(latest.start_at?duration:invitation),seat:msg.seat,
    members:members.map(m=>m.seat),signals},200,origin)
}
function reply(row,seat,members,now,origin){
  return json({now,start:row.start_at,setup:JSON.parse(row.setup),
    expires:row.opened+(row.start_at?duration:invitation),seat,members},200,origin)
}
export async function exchangeMulti(request,env,now=Date.now()){
  try{return await route(request,env,now)}
  catch(error){
    console.error('Multiplayer request failed',error)
    return json({error:'unavailable'},503)
  }
}
