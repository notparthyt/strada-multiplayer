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
