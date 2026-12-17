import test from 'node:test'
import assert from 'node:assert/strict'
import {MultiLink} from '../src/multi-link.js'
import {newRoom,newTicket} from '../src/private-link.js'

test('Unconfigured or rate-limited Baton falls back to Cloudflare STUN with a visible notice',async()=>{
  const previousFetch=globalThis.fetch
  const notices=[]
  const link=new MultiLink({code:newRoom(),seat:0,key:newTicket()},{notice:message=>notices.push(message)})
  link.room='a'.repeat(64)
  try{
    for(const error of ['turn_unconfigured','rate_limited']){
      globalThis.fetch=async(_url,options)=>{
        assert.equal(JSON.parse(options.body).op,'turn')
        return new Response(JSON.stringify({error}),{status:error==='rate_limited'?429:503})
      }
      const [server]=await link.iceServers()
      assert.deepEqual(server.urls,['stun:stun.cloudflare.com:3478','stun:stun.cloudflare.com:443'])
    }
  }finally{
    globalThis.fetch=previousFetch
  }
  assert.equal(notices.length,2)
  assert.match(notices[0],/not configured/)
  assert.match(notices[1],/rate-limited/)
})

test('A host peer publishes its offer after ICE gathering completes',async()=>{
  const previousPeerConnection=globalThis.RTCPeerConnection
  class PeerConnection{
    constructor(){this.iceGatheringState='complete';this.connectionState='new';this.signalingState='stable'}
    createDataChannel(label){return {label,readyState:'connecting',bufferedAmount:0,close(){},send(){}}}
    async createOffer(){return {type:'offer',sdp:'v=0\r\na=candidate:1 1 UDP 1 192.0.2.1 9 typ host\r\n'}}
    async setLocalDescription(description){this.localDescription=description;this.signalingState='have-local-offer'}
    close(){this.connectionState='closed';this.iceGatheringState='closed'}
  }
  globalThis.RTCPeerConnection=PeerConnection
  const link=new MultiLink({code:newRoom(),seat:0})
  link.cipher=Promise.resolve({seal:async()=> 'c2VhbGVk'})
  link.wake=()=>{}
  try{
    link.process({now:Date.now(),start:0,setup:{sector:0},members:[0,1]})
    for(let i=0;i<20&&!link.outgoing.size;i++)await new Promise(resolve=>setTimeout(resolve,5))
    assert.equal(link.outgoing.size,1)
    assert.equal(link.peers.get(1).retries||0,0)
  }finally{
    for(const peer of link.peers.values()){
      clearTimeout(peer.retryTimer)
      peer.close()
    }
    link.running=false
    globalThis.RTCPeerConnection=previousPeerConnection
  }
})
