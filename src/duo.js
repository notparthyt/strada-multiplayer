import {arrival,newRoom,normalizeCode,roomText,validTicket} from './private-link.js'
import {MultiLink} from './multi-link.js'
import {RoadPair,readFrame} from './road-pair.js'
import {scanCode} from './invite-qr.js'
import {sections,stageAt,STAGE,LENGTH,clamp} from './route.js'
import {lineup} from './motor.js'
import {icon} from './icons.js'

const hostStore='strada-host-v1',roomStore='strada-drive-v1'
const $=id=>document.getElementById(id)
const errors={
  request:'Check the invitation code and try again.',
  network:'Could not reach the lobby. Check your connection and try again.',
  offline:'The private server is unavailable on this version.',
  busy:'A drive is already open. Replacing it disconnects both drivers.',
  away:'A driver went offline. Wait for them or make a new invitation.',
  closed:'This invitation is closed, full or expired. Ask the host for a new one.',
  full:'This drive already has 12 players. Ask the host for another invitation.'
}
function remember(area,name,value){
  try{
    if(value===undefined)return window[area].getItem(name)
    if(value==null)window[area].removeItem(name)
    else window[area].setItem(name,value)
  }catch{}
}
const row=(action,label,art,primary=false)=>'<button data-action="duo-'+action+'" class="row duplex'+(primary?' entry':'')+'">'+
  icon(art)+'<span>'+label+'</span></button>'
const offline='Multiplayer needs the online game and its configured signaling service.'
export class Duo{
  constructor(app,staging=false){
    this.app=app
    this.online=!staging&&/^https?:$/.test(location.protocol)&&
      (!location.hostname.endsWith('github.io')||!!import.meta.env?.VITE_MULTIPLAYER_API)
    this.sector=0
    this.raceMode=false
    this.notice=''
    this.code=''
    this.host=''
    this.link=null
    this.busy=false
    this.locked=false
    this.phase=''
    if(!this.online)return
    const entry=arrival(location.hash||'')
    if(entry.host||entry.code){
      try{history.replaceState(null,'',location.pathname+location.search)}catch{}
      this.inbound=true
    }
    const saved=remember('sessionStorage',hostStore)||remember('localStorage',hostStore)
    this.host=entry.host||(validTicket(saved)?saved:'')
    if(entry.host)remember('sessionStorage',hostStore,this.host)
    this.code=entry.code
    this.joinForm=!!entry.code||!this.host
    this.saved=!!this.host&&this.host===remember('localStorage',hostStore)
    try{
      const data=JSON.parse(remember('sessionStorage',roomStore))
      if(data&&validTicket(data.key)&&normalizeCode(data.code)&&Number.isInteger(data.seat)&&data.seat>=0&&data.seat<12)this.resume=data
    }catch{}
  }
  ready(){
    if(!this.online)return
    if(this.inbound||this.resume){
      this.app.menu.show('lobby')
      if(this.resume&&(!this.code||this.code===this.resume.code))this.connect('resume')
    }
  }
  get active(){return !!this.app.state.pair}
  get setup(){return this.link?.setup}
  get invitation(){
    const url=new URL(location.href)
    url.hash=''
    return url.href+'#join='+this.link.code
  }
  get waiting(){return !!this.link&&!this.link.start}
  get startDelay(){return this.link?.start?this.link.start-this.link.clock:0}
  partner(){
    return [...(this.app.state.pair?.peers?.values()||[])].map(peer=>peer.peer).find(peer=>peer.active)
  }
  updateExpiry(){
    const label=$('expiry')
    if(!label||!this.link?.expires)return
    const seconds=Math.max(0,Math.ceil((this.link.expires-this.link.clock)/1000))
    const value=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
    if(label.textContent!==value)label.textContent=value
  }
  refresh(force=false){
    this.updateExpiry()
    const l=this.link
    const key=[this.busy,this.notice,!!l,!!l?.linked,l?.members?.length,!!l?.failures,this.joinForm,this.saved,this.replace].join('/')
    if(force||key!==this.phase){
      this.phase=key
      if(this.app.menu.page==='lobby'){
        this.app.menu.index=0
        this.app.menu.build()
      }
    }
  }
  async connect(op,replace=false){
    if(this.busy||this.link)return
    if(!this.online){this.notice=offline;this.refresh();return}
    const join=op==='join'
    if(join){
      this.code=normalizeCode($('driveCode')?.value||'')
      if(!this.code){this.notice='Enter the 12 characters from the host.';this.refresh(true);$('driveCode')?.focus();return}
    }
    this.busy=true
    this.showUrl=false
    this.notice=''
    const app=this.app,p=app.prefs
    const identity=op==='resume'?this.resume:join?{code:this.code}:{code:newRoom(),seat:0}
    const l=this.link=new MultiLink(identity,{
      frame:(clock,seat)=>app.state.pair?.frame(app.state,p,clock,!!app.menu.page||document.hidden,seat),
      receive:(data,clock,seat)=>app.state.pair?.receive(data,clock,seat),
      changed:()=>this.refresh(),
      notice:message=>{
        if(this.notice===message)return
        this.notice=message
        if(app.menu.page==='lobby')this.refresh(true)
        else app.hud.toast(message,3.4)
      },
      start:row=>this.enter(row),
      lobby:()=>this.returnToLobby(),
      end:error=>this.ended(error)
    })
    this.refresh()
    try{
      await l.begin(op,op==='create'?{host:this.host,replace,setup:{
        sector:this.sector,weather:p.weather,sky:p.sky,car:p.car,race:this.raceMode
      }}:{})
      if(this.link!==l)return
      this.replace=false
      this.resume=l.identity
      remember('sessionStorage',roomStore,JSON.stringify(this.resume))
    }catch(e){
      if(this.link!==l)return
      l.stop()
      this.link=null
      this.replace=e.message==='busy'
      if(op==='resume'&&e.message==='closed')this.forgetDrive()
      this.notice=op==='create'&&e.message==='closed'?'This device needs a valid host pass.':errors[e.message]||errors.network
    }finally{
      if(!this.link||this.link===l){this.busy=false;this.refresh(true)}
    }
  }
  checkpoint(){
    const {state,prefs}=this.app,l=this.link
    if(!state.pair||!l?.running||!l.start)return
    // On the direct route the server copy can lag a few seconds. This is
    // only a position hint for this tab, never an alternative to admission.
    const parked=state.pair.frame(state,prefs,l.clock,true)
    if(readFrame(parked))remember('sessionStorage',roomStore,JSON.stringify({...l.identity,parked}))
  }
  enter(row){
    const a=this.app,s=a.state,l=this.link
    this.raceMode=!!row.setup.race
    const prev=restorePosition(row.mine,this.resume,l)
    const station=prev?clamp(prev.d,0,LENGTH-10):row.setup.sector*STAGE
    s.pair=new RoadPair(l.seat)
    s.pair.mesh=true
    for(const seat of l.members)if(seat!==l.seat)s.pair.addPeer(seat)
    if(prev)s.pair.resume(prev)
    if(!a.menu.page)a.clearInput()
    a.restart(station,'pair')
    s.pair.race=!!row.setup.race
    if(prev){
      s.d=clamp(prev.d,0,LENGTH-10)
      s.l=clamp(prev.l,-8.8,8.8)
    }else{
      s.d=clamp(station+Math.floor(l.seat/3)*7,0,LENGTH-10)
      s.l=[-2,0,2][l.seat%3]
    }
    this.locked=true
    this.finishTimes=new Map()
    this.raceOrderKey=''
    this.updateRace()
    this.code=''
    this.notice=''
    this.tickGate()
    a.audio.cue('confirm')
  }
  returnToLobby(){
    const a=this.app,s=a.state
    this.raceMode=!!this.link?.setup?.race
    this.locked=false
    this.code=''
    this.notice=''
    if(s.pair)a.restart(clamp(s.d,0,LENGTH-10),'drive')
    a.menu.show('lobby')
    this.refresh(true)
  }
  tickGate(){
    const a=this.app,s=a.state
    if(!s.pair||!this.link)return
    s.pair.suspended=!!a.menu.page||document.hidden
    const delay=this.startDelay
    if(s.pair.race&&delay<=0)s.started=true
    const connected=[...s.pair.peers.values()].some(peer=>peer.peer.active)
    const awaiting=!connected&&delay> -1700
    const value=delay>0?delay>3030?'Ready':String(Math.ceil(delay/1000)):awaiting?'Connecting':delay> -850?'Go':''
    const flag=$('duoCount')
    if(flag){
      if(flag.textContent!==value){
        flag.textContent=value
        if(value&&value!=='Connecting')a.audio.cue(value==='Go'?'confirm':'tap')
      }
      flag.hidden=!value
    }
    if(this.locked&&delay<=0&&!awaiting){
      this.locked=false
      a.step=0
      a.last=0
      a.invalidate()
    }
    this.updateRace()
    if(!a.menu.page&&this.wasPaused)s.pair.safe=Math.max(s.pair.safe,.68)
    this.wasPaused=!!a.menu.page
  }
  updateRace(){
    const a=this.app,s=a.state,l=this.link
    if(!s.pair?.race||!l?.start)return
    const elapsed=Math.max(0,(l.clock-l.start)/1000)
    if(s.finished&&!this.finishTimes.has(l.seat))this.finishTimes.set(l.seat,elapsed)
    const rows=l.members.map(seat=>{
      if(seat===l.seat)return {
        seat,name:'You',player:true,carId:s.carId,tint:a.prefs.paints[s.carId],d:s.d,
        finished:s.finished,finishTime:this.finishTimes.get(seat)??null
      }
      const peer=s.pair.peers.get(seat)?.peer
      const start=l.setup.sector*STAGE+Math.floor(seat/3)*7
      if(peer?.finished&&!this.finishTimes.has(seat))this.finishTimes.set(seat,elapsed)
      return {
        seat,name:'Driver '+(seat+1),carId:peer?.id??0,tint:peer?.tint??0,
        d:peer?.active?peer.d:start,finished:!!peer?.finished,
        finishTime:this.finishTimes.get(seat)??null
      }
    })
    rows.sort((x,y)=>{
      if(x.finished!==y.finished)return x.finished?-1:1
      if(x.finished)return x.finishTime-y.finishTime
      return y.d-x.d||x.seat-y.seat
    })
    const place=rows.findIndex(row=>row.seat===l.seat)+1
    const leader=rows[0]
    s.race={
      order:rows,place,total:rows.length,difficulty:0,elapsed,
      ahead:place===1?0:Math.max(0,rows[place-2].d-s.d),
      behind:place===1?Math.max(0,s.d-rows[1]?.d):null,
      leaderGapTime:place===1?0:Math.max(0,elapsed-(leader.finishTime??elapsed))
    }
    const key=rows.map((row,index)=>row.seat+':'+index+':'+Number(row.finished)).join(',')
    if(key!==this.raceOrderKey){
      this.raceOrderKey=key
      if(['standings','duoFinish'].includes(a.menu.page))a.menu.build()
    }
  }
  status(){
    const a=this.app,s=a.state,l=this.link
    if(!s.pair||!l)return ''
    const t=this.partner()
    if(!t)return l.members.length+' / 12 drivers  ·  Connecting'
    const d=Math.round((t.d-s.d)*(a.prefs.imperial?3.28084:1))
    const gap=Math.abs(d)
    const distance=gap>(a.prefs.imperial?1100:900)?
      (gap/(a.prefs.imperial?5280:1000)).toFixed(1)+(a.prefs.imperial?' mi':' km'):gap+(a.prefs.imperial?' ft':' m')
    const stale=performance.now()-l.lastFrame>2600
    const msg=stale||!t.active?(this.locked?'Joining':'Reconnecting'):
      t.finished?'At the finish':t.paused?'Paused':t.wrecked?'Recovering':
      gap<3?'Alongside':distance+(d>0?' ahead':' behind')
    return l.members.length+' / 12 drivers  ·  '+msg
  }
  forgetDrive(){
    remember('sessionStorage',roomStore,null)
    this.resume=null
  }
  ended(reason){
    const a=this.app,s=a.state
    const location=s.d
    this.link=null
    this.busy=false
    this.locked=false
    this.replace=false
    this.code=''
    this.joinForm=!this.host
    this.forgetDrive()
    if(s.pair){
      a.restart(Math.min(location,LENGTH-7),'drive')
      a.hud.toast(reason==='network'?'Connection lost. Back in solo.':'Private drive ended',3.2)
    }else if(reason){
      this.notice=errors[reason]||errors.closed
      this.refresh(true)
    }
  }
  disconnect(){
    const l=this.link
    if(l)void l.leave()
    this.ended()
    this.notice=''
    this.refresh(true)
  }
  closeWaiting(){
    this.confirmForget=false
    if(this.waiting)this.disconnect()
    this.notice=''
    this.replace=false
    this.joinForm=!this.host
  }
  regroup(){
    const a=this.app,s=a.state,t=this.partner()
    if(!t?.active)return
    const l=this.link,station=clamp(t.d-11,0,LENGTH-5)
    const peer=s.pair,life=peer.life
    a.restart(station,'pair')
    s.pair=peer
    s.l=t.l>=0?-1.73:1.73
    if(peer.life===life)peer.resetCar()
    this.locked=false
    a.hud.toast('Back together',1.8)
    l.wake()
  }
  async act(name,step){
    const a=this.app,l=this.link
    if(name==='leave'){this.disconnect();return}
    if(name==='cancel'){this.disconnect();a.menu.back();return}
    if(this.busy)return
    if(name==='regroup'){this.regroup();return}
    if(name!=='forget')this.confirmForget=false
    if(name==='create'||name==='replace'){await this.connect('create',name==='replace');return}
    if(name==='join'){await this.connect('join');return}
    if(name==='admit'&&l?.host&&l.members.length>1){
      this.busy=true;this.notice=''
      try{await l.startTogether()}catch(e){this.notice=errors[e.message]||errors.network}
      this.busy=false;this.refresh(true);return
    }
    if(name==='lobby'&&l?.host){
      this.busy=true;this.notice=''
      try{await l.backToLobby()}catch(e){this.notice=errors[e.message]||errors.network}
      this.busy=false;this.refresh(true);return
    }
    if(name==='copy'&&this.waiting){
      const url=this.invitation
      try{
        await navigator.clipboard.writeText(url)
        this.notice='Invite link copied'
      }catch{
        this.showUrl=true
        this.notice='Select the invitation link to copy it.'
      }
      this.refresh(true);$('inviteUrl')?.select();return
    }
    if(name==='share'&&this.waiting){
      try{await navigator.share({title:'Strada · Private drive',url:this.invitation})}
      catch(e){if(e.name!=='AbortError')return this.act('copy')}
      return
    }
    if(l)return
    if(name==='sector')this.sector=(this.sector+step+sections.length)%sections.length
    if(name==='race')this.raceMode=!this.raceMode
    if(name==='car'){
      this.busy=true
      if($('driveCode'))this.code=normalizeCode($('driveCode').value)
      this.refresh(true)
      try{await a.select((a.state.carId+step+lineup.length)%lineup.length)}catch{this.notice='Car unavailable. Try again.'}
      finally{this.busy=false}
    }
    if(name==='remember'){
      remember('localStorage',hostStore,this.saved?null:this.host)
      this.saved=remember('localStorage',hostStore)===this.host
    }
    if(name==='forget'&&!this.confirmForget){this.confirmForget=true;this.notice='You’ll need the original host pass to create another invitation.';this.refresh(true);return}
    this.confirmForget=false
    if(name==='forget'){
      remember('localStorage',hostStore,null);remember('sessionStorage',hostStore,null)
      this.host='';this.saved=false;this.joinForm=true
    }
    if(name==='switch'){
      this.joinForm=!this.joinForm
      this.replace=false;this.notice='';this.code=''
    }
    this.refresh(true)
  }
  markup(adjust){
    const l=this.link
    let body=''
    const car=adjust('duo-car','My car',lineup[this.app.state.carId].name,'car')
    if(!this.online)return '<div class="stack"><p class="driveNote">'+offline+'</p></div>'
    if(this.busy){
      body='<p class="driveNote" role="status">Preparing the drive…</p>'
    }else if(l?.linked){
      const location=sections[l.setup.sector].name
      if(l.host){
        body='<div class="inviteBlock">'+scanCode(this.invitation)+'<div><span class="driveTag">Invitation code</span>'+
          '<strong class="roomCode">'+roomText(l.code)+'</strong><p class="driveNote">'+location+' · '+l.members.length+' / 12 drivers · <span id="expiry"></span> left</p></div></div>'+
          row('copy','Copy invite link','duoCopy',true)+(navigator.share?row('share','Share invitation','duoShare'):'')+
          (l.members.length>1?row('admit',l.setup.race?'Start race':'Start together','resume',true):'<p class="driveNote">Waiting for drivers to join. Share the code or invite link.</p>')+
          (this.showUrl?'<input id="inviteUrl" readonly aria-label="Invitation link">':'')
      }else{
        body='<p class="driveLead">Waiting for the host to start'+(l.setup.race?' the race':'')+'</p><p class="driveNote">'+location+
          ' · '+l.members.length+' / 12 drivers</p>'
      }
      if(l.failures)body+='<p class="driveNote">Reconnecting…</p>'
      body+=row('cancel',l.host?'Cancel invitation':'Leave lobby','close')
    }else if(this.joinForm){
      body='<label for="driveCode" class="driveTag">Invitation code</label>'+
        '<input id="driveCode" placeholder="XXXX XXXX XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="160" enterkeyhint="go" value="'+normalizeCode(this.code)+'">'+
        row('join','Request to join','duo',true)+car+
        (this.host?row('switch','Host instead','duoKey'):'')+
        '<p class="driveNote">'+(this.host?'Enter a host’s code or open an invite link.':'To host from this device, open your private host launcher first. Then choose Host multiplayer.')+' Up to 12 drivers can join the same route.</p>'
    }else{
      body=(this.replace?row('replace','Replace open drive','restart',true):row('create','Host a drive','duo',true))+
        adjust('duo-sector','Start',sections[this.sector].name,'pin')+
        adjust('duo-race','Mode',this.raceMode?'Point-to-point race':'Free drive','flag')+car+
        row('remember',this.saved?'Saved on this device':'Remember this device',this.saved?'check':'duoKey')+
        '<div class="extraDuo">'+row('switch','Join with code','duoCopy')+row('forget',this.confirmForget?'Forget now':'Forget host pass','close')+'</div>'+
        '<p class="driveNote">Private peer-to-peer drive for up to 12 cars. Every driver shares the selected route, race format, weather and light.</p>'
    }
    if(this.notice)body='<p class="driveMessage" role="status">'+this.notice+'</p>'+body
    return '<div class="stack lobbyBody">'+body+'</div>'
  }
  bind(){
    this.updateExpiry()
    const input=$('driveCode')
    if(input){
      input.addEventListener('keydown',e=>{
        if(e.key==='Escape'){e.preventDefault();input.blur()}
        if(e.key==='Enter'){e.preventDefault();this.act('join')}
      })
      input.addEventListener('input',()=>{
        const value=normalizeCode(input.value)
        if(value)input.value=roomText(value)
      })
    }
    const out=$('inviteUrl')
    if(out&&this.link)out.value=this.invitation
  }
}

export function restorePosition(mine,saved,link){
  const server=readFrame(mine)
  if(!saved||saved.key!==link.key||saved.code!==link.code||saved.seat!==link.seat)return server
  const tab=readFrame(saved.parked)
  if(!tab?.paused||tab.stamp<link.start-5000||tab.stamp>link.clock+1500)return server
  if(server&&(server.stamp>=tab.stamp||server.life>tab.life))return server
  return tab
}
