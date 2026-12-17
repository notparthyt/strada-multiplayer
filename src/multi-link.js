import {newRoom,newTicket,normalizeCode,validTicket} from './private-link.js'

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const utf=new TextEncoder()
const base64=data=>btoa(String.fromCharCode(...new Uint8Array(data)))
const bytes=value=>Uint8Array.from(atob(value),x=>x.charCodeAt(0))
const digest=text=>crypto.subtle.digest('SHA-256',utf.encode(text))
const endpoint=import.meta.env?.VITE_MULTIPLAYER_API||'/api/drive12'
function validFrame(value){
  return typeof value==='string'&&value.length<=1800
}
async function roomCipher(code){
  const key=await crypto.subtle.importKey('raw',await digest('signal/2/'+code),'AES-GCM',false,['encrypt','decrypt'])
  return {
    async seal(msg){
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,utf.encode(JSON.stringify(msg)))
      const packet=new Uint8Array(encrypted.byteLength+12)
      packet.set(iv);packet.set(new Uint8Array(encrypted),12)
      return base64(packet)
    },
    async read(value){
      const packet=bytes(value)
      const result=await crypto.subtle.decrypt({name:'AES-GCM',iv:packet.subarray(0,12)},key,packet.subarray(12))
      return JSON.parse(new TextDecoder().decode(result))
    }
  }
}

class MultiPeer{
  constructor(link,seat){
    this.link=link
    this.seat=seat
    this.pc=null
    this.dc=null
    this.id=''
    this.seenSignal=''
    this.ready=false
    this.last=0
    this.opening=null
    this.generation=0
  }
  get initiator(){return this.link.seat<this.seat}
  async open(){
    if(this.opening)return this.opening
    this.close()
    clearTimeout(this.retryTimer)
    const generation=this.generation
    const opening=(async()=>{
      const iceServers=await this.link.iceServers()
      if(generation!==this.generation||!this.link.running)return null
      const pc=this.pc=new RTCPeerConnection({iceServers})
      pc.onconnectionstatechange=()=>{
        if(pc===this.pc&&['failed','closed'].includes(pc.connectionState))this.close(true)
      }
      if(this.initiator)this.attach(pc,pc.createDataChannel('strada1',{ordered:false,maxRetransmits:0}))
      else pc.ondatachannel=e=>this.attach(pc,e.channel)
      return pc
    })()
    this.opening=opening
    try{return await opening}
    finally{if(this.opening===opening)this.opening=null}
  }
  attach(pc,dc){
    if(pc!==this.pc||dc.label!=='strada1'||this.dc){dc.close();return}
    this.dc=dc
    dc.onopen=()=>{
      if(pc!==this.pc)return
      this.last=performance.now()
      this.ready=true
      this.retries=0
      clearTimeout(this.retryTimer)
      this.link.outgoing.delete(this.seat)
      this.link.changed()
    }
    dc.onmessage=({data})=>{
      if(pc!==this.pc||!validFrame(data))return
      if(this.link.receive(data,this.link.clock,this.seat))this.last=performance.now()
    }
    dc.onclose=dc.onerror=()=>{if(pc===this.pc)this.close(true)}
  }
  async publish(pc,type){
    await new Promise(resolve=>{
      let timer
      const done=()=>{
        clearTimeout(timer)
        if(pc.iceGatheringState!=='complete')pc.onicegatheringstatechange=null
        resolve()
      }
      timer=setTimeout(done,8000)
      pc.onicegatheringstatechange=()=>{
        if(pc.iceGatheringState==='complete')done()
      }
      if(pc.iceGatheringState==='complete')done()
    })
    if(pc!==this.pc)return
    const sdp=pc.localDescription?.sdp
    if(!sdp?.includes('a=candidate:')){this.close(true);return}
    const cipher=await this.link.cipher
    const payload=await cipher.seal({id:this.id,type,sdp})
    this.link.outgoing.set(this.seat,{to:this.seat,id:this.id,payload,sentAt:-Infinity})
    this.link.wake(0)
  }
  async offer(){
    if(!this.initiator||!this.link.running||this.pc||this.opening)return
    const pc=await this.open()
    if(!pc)return
    this.id=newTicket()
    await pc.setLocalDescription(await pc.createOffer())
    await this.publish(pc,'offer')
  }
  async signal(message){
    if(!this.link.running||message.id===this.seenSignal)return
    const value=await (await this.link.cipher).read(message.payload)
    if(!value||value.id!==message.id||typeof value.sdp!=='string'||!['offer','answer'].includes(value.type))return
    this.seenSignal=message.id
    if(this.initiator){
      if(value.type!=='answer'||this.id!==value.id||this.pc?.signalingState!=='have-local-offer')return
      await this.pc.setRemoteDescription({type:'answer',sdp:value.sdp})
    }else{
      if(value.type!=='offer')return
      const pc=await this.open()
      if(!pc)return
      this.id=value.id
      await pc.setRemoteDescription({type:'offer',sdp:value.sdp})
      if(pc!==this.pc)return
      await pc.setLocalDescription(await pc.createAnswer())
      await this.publish(pc,'answer')
    }
  }
  send(frame){
    if(!frame||!this.ready||this.dc?.readyState!=='open'||this.dc.bufferedAmount>4096)return
    try{this.dc.send(frame)}catch{this.close(true)}
  }
  close(retry=false){
    this.generation++
    this.opening=null
    clearTimeout(this.retryTimer)
    this.retryTimer=null
    const pc=this.pc
    this.pc=null;this.dc=null;this.ready=false
    if(pc)pc.close()
    if(retry)this.link.retry(this)
  }
}

export class MultiLink{
  constructor(identity={},hooks={}){
    this.code=normalizeCode(identity.code)||newRoom()
    this.seat=Number.isInteger(identity.seat)?identity.seat:null
    this.key=validTicket(identity.key)?identity.key:newTicket()
    this.host=this.seat===0
    this.hooks=hooks
    this.running=true
    this.linked=false
    this.members=[]
    this.peers=new Map()
    this.outgoing=new Map()
    this.failures=0
    this.start=0
    this.offset=0
    this.samples=[]
    this.lastFrame=0
    this.lastContact=0
    this.cipher=roomCipher(this.code)
    this.wake=ms=>this.schedule(ms)
    this.reconnect=()=>{if(!document.hidden)this.wake(0)}
  }
  get clock(){return performance.now()+this.offset}
  get identity(){return {code:this.code,key:this.key,seat:this.seat,room:this.room}}
  get fast(){return [...this.peers.values()].some(p=>p.ready&&performance.now()-p.last<1100)}
  changed(){this.hooks.changed?.()}
  retry(peer){
    if(!this.running||!this.members.includes(peer.seat)||peer.retryTimer)return
    peer.retries=(peer.retries||0)+1
    const delay=Math.min(30000,1800*2**Math.min(peer.retries-1,4))
    peer.retryTimer=setTimeout(()=>{
      peer.retryTimer=null
      if(this.running&&peer.initiator&&!peer.pc)peer.offer().catch(()=>peer.close(true))
    },delay)
  }
  async call(op,payload={}){
    const controller=new AbortController()
    const timeout=setTimeout(()=>controller.abort(),5500)
    const t=performance.now()
    let response,result
    try{
      const request={op,code:this.code,key:this.key,room:this.room,...payload}
      if(Number.isInteger(this.seat))request.seat=this.seat
      response=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
        signal:controller.signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify(request)})
      result=await response.json()
    }catch{throw Error('network')}finally{clearTimeout(timeout)}
    if(!response.ok){
      const error=result.error||'network'
      throw Error(response.status>=500&&
        !['offline','turn_unconfigured'].includes(error)?'network':error)
    }
    if(op==='close'||op==='leave'||!this.running)return result
    if(op==='turn')return result
    if(!Number.isFinite(result.now)||!result.setup||!Array.isArray(result.members))throw Error('network')
    const now=performance.now(),lag=now-t
    this.samples.push([lag,result.now-(now+t)*.5])
    if(this.samples.length>12)this.samples.shift()
    const best=this.samples.reduce((a,b)=>a[0]<b[0]?a:b)
    this.offset=best[1]
    this.rtt=best[0]
    return result
  }
  async claim(op,payload){
    try{return await this.call(op,payload)}
    catch(error){
      if(error.message!=='network'||!this.running)throw error
      await wait(350)
      if(!this.running)throw error
      return this.call(op,payload)
    }
  }
  async iceServers(){
    try{
      const result=await this.call('turn')
      if(!Array.isArray(result.iceServers)||!result.iceServers.length)throw Error('network')
      return result.iceServers
    }catch(error){
      if(!['turn_unconfigured','rate_limited','network'].includes(error.message))throw error
      const notice=error.message==='turn_unconfigured'?
        'Baton TURN is not configured; trying direct peer connections.':
        error.message==='rate_limited'?
          'TURN credential requests are rate-limited; trying direct peer connections.':
          'TURN credentials are temporarily unavailable; trying direct peer connections.'
      this.hooks.notice?.(notice)
      return [{urls:['stun:stun.cloudflare.com:3478','stun:stun.cloudflare.com:443']}]
    }
  }
  async begin(op,options={}){
    if(!this.code||!validTicket(this.key))throw Error('request')
    if(typeof RTCPeerConnection!=='function'||!crypto?.subtle)throw Error('offline')
    this.room=Array.from(new Uint8Array(await digest('multi-room/1/'+this.code)),
      v=>v.toString(16).padStart(2,'0')).join('')
    if(!this.running)return
    const payload=op==='create'?{seat:0,host:options.host,setup:options.setup}:{}
    const result=await this.claim(op==='resume'?'sync':op,payload)
    if(!this.running)return
    this.seat=result.seat
    this.host=this.seat===0
    if(!Number.isInteger(this.seat)||this.seat<0||this.seat>11)throw Error('request')
    this.linked=true
    addEventListener('online',this.reconnect)
    document.addEventListener('visibilitychange',this.reconnect)
    this.process(result)
    this.wake(0)
  }
  async startTogether(){
    if(!this.host||this.start||!this.running)return
    const result=await this.claim('start')
    if(this.running)this.process(result)
    this.wake(0)
  }
  async backToLobby(){
    if(!this.host||!this.start||!this.running)return
    const result=await this.claim('lobby')
    if(this.running)this.process(result)
    this.wake(0)
  }
  process(row){
    if(!this.running)return
    this.failures=0
    this.lastContact=performance.now()
    this.expires=row.expires
    this.setup=row.setup
    this.members=row.members
    const backToLobby=!!this.start&&!row.start
    if(backToLobby){
      clearInterval(this.tx)
      this.tx=null
      this.start=0
    }
    const active=new Set(row.members)
    for(const [seat,peer] of this.peers){
      if(active.has(seat))continue
      peer.close()
      this.peers.delete(seat)
      this.outgoing.delete(seat)
    }
    for(const seat of row.members){
      if(seat===this.seat)continue
      let peer=this.peers.get(seat)
      if(!peer){
        peer=new MultiPeer(this,seat)
        this.peers.set(seat,peer)
        if(peer.initiator)peer.offer().catch(()=>peer.close(true))
      }
    }
    for(const message of row.signals||[]){
      this.peers.get(message.fromSeat)?.signal(message).catch(()=>this.peers.get(message.fromSeat)?.close(true))
    }
    if(backToLobby)this.hooks.lobby?.(row)
    if(row.start&&!this.start){
      this.start=row.start
      this.hooks.start?.(row)
      this.tx=setInterval(()=>{
        if(!this.start||!this.running)return
        for(const [seat,peer] of this.peers){
          const frame=this.hooks.frame?.(this.clock,seat)
          peer.send(frame)
        }
      },45)
    }
    this.hooks.changed?.()
  }
  receive(frame,clock,seat){
    if(!this.running||!this.start||!validFrame(frame))return false
    if(this.hooks.receive?.(frame,clock,seat)){
      this.lastFrame=performance.now()
      return true
    }
    return false
  }
  schedule(ms=0){
    if(!this.running||!this.linked)return
    if(this.busy){this.again=true;return}
    clearTimeout(this.timer)
    this.timer=setTimeout(()=>this.sync(),ms)
  }
  async sync(){
    if(!this.running||this.busy)return
    this.busy=true
    const signal=[...this.outgoing.values()].find(row=>performance.now()-row.sentAt>4500)
    if(signal)signal.sentAt=performance.now()
    try{
      const result=await this.call('sync',signal?{signal}: {})
      if(!this.running)return
      this.process(result)
    }catch(error){
      if(!this.running)return
      if(error.message==='closed'||error.message==='request'){this.stop('closed');return}
      this.failures++
      this.hooks.changed?.()
      if(performance.now()-this.lastContact>=120000){this.stop('network');return}
    }finally{this.busy=false}
    const delay=this.again?0:this.failures?Math.min(4100,this.failures*720):
      this.outgoing.size?120:this.start&&this.fast?1300:900
    this.again=false
    this.schedule(delay)
  }
  async leave(){
    if(!this.running)return
    const op=this.host?'close':'leave'
    this.stop()
    if(this.room){
      try{await this.call(op)}catch{}
    }
  }
  stop(reason){
    if(!this.running)return
    this.running=false
    removeEventListener('online',this.reconnect)
    document.removeEventListener('visibilitychange',this.reconnect)
    clearTimeout(this.timer);clearInterval(this.tx)
    for(const peer of this.peers.values())peer.close()
    this.peers.clear()
    if(reason)this.hooks.end?.(reason)
  }
}
