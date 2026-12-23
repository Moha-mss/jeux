/* Horaires en direct du tram de Bordeaux.
   Source : service SIRI Lite de Bordeaux Métropole, open data, clé publique publiée dans sa documentation.
   Rend des courses simples : {id, line, off (annulée), calls:[{name, aa, a, ad, d}]}, heures en secondes Unix.
   aa et ad : prévu. a et d : attendu (passé réel ou estimation), null si le flux ne le donne pas. */
window.DIRECT=(()=>{
  const BASE='https://bdx.mecatran.com/utw/ws/siri/2.0/bordeaux/estimated-timetable.json?AccountKey=opendata-bordeaux-metropole-flux-gtfs-rt';
  const REF={A:59,B:60,C:61,D:62,E:163,F:164};
  const find=(x,k)=>{if(!x||typeof x!=='object')return;if(k in x)return x[k];for(const v of Object.values(x)){const r=find(v,k);if(r!==undefined)return r}};
  const sec=t=>{const v=t?Date.parse(t)/1000:NaN;return isFinite(v)?v:null};
  const parse=(j,line)=>{const v=find(j,'EstimatedVehicleJourney');if(!Array.isArray(v))return[];
    return v.map(x=>({id:x.VehicleJourneyRef?.value||'',line,off:!!x.Cancellation,seen:x.Monitored!==false,
      calls:(x.EstimatedCalls?.EstimatedCall||[]).map(c=>({name:c.StopPointName?.[0]?.value||'',off:!!c.Cancellation||c.DepartureStatus==='cancelled'||c.ArrivalStatus==='cancelled',aa:sec(c.AimedArrivalTime),a:sec(c.ExpectedArrivalTime),ad:sec(c.AimedDepartureTime),d:sec(c.ExpectedDepartureTime)}))}))};
  const one=async(line,dir,extra='')=>{const c=new AbortController(),k=setTimeout(()=>c.abort(),15000);
    try{const r=await fetch(`${BASE}&LineRef=bordeaux:Line:${REF[line]}:LOC&DirectionRef=${dir}${extra}`,{signal:c.signal});if(!r.ok)throw Error(r.status);const j=await r.json();return{at:sec(find(j,'ResponseTimestamp')),runs:parse(j,line)}}finally{clearTimeout(k)}};
  // ---------- from the feed to the map ----------
  const ALIAS={'gare pessac alouette':'gare de pessac alouette','arts metiers':'arts et metiers','paul doumer':'place paul doumer','parc des expositions':'parc des expositions stade','aeroport':'merignac aeroport'};
  const norm=n=>{const k=n.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();return ALIAS[k]||k};
  // places a run on the service (one track, one direction) that serves its stops in order
  const place=(run,svcs,name)=>{const calls=run.calls.filter(c=>!c.off&&(c.ad??c.aa)!=null);if(run.off||calls.length<2)return null;let win=null;
    for(const s of svcs){if(s.line!==run.line)continue;const names=s.names||(s.names=s.stops.map(i=>norm(name(i)))),ix=[],cs=[];let from=0;
      for(const c of calls){const j=names.indexOf(norm(c.name),from);if(j<0)continue;ix.push(j);cs.push(c);from=j+1}
      if(ix.length>1&&(!win||ix.length>win.ix.length))win={s,ix,cs,lost:calls.length-ix.length}}
    return win};
  // arrival and departure at each stop: real or expected time first, else the plan plus the last known delay
  const times=(cs,travel)=>{const n=cs.length,a=[],d=[],plan=cs.map(c=>c.aa??c.ad);let late=0;
    cs.forEach((c,i)=>{const pa=c.aa??c.ad,pd=c.ad??c.aa;a[i]=c.a??pa+late;if(i)a[i]=Math.max(a[i],d[i-1]+5);d[i]=Math.max(c.d??pd+late,a[i]+(i<n-1?15:0));if(!i)d[0]=c.d??c.a??pd;if((c.d??c.a)!=null)late=(c.d??c.a)-(c.d!=null?pd:pa)});
    if(a[1]-d[0]>travel(0)*2.5+60)d[0]=a[1]-travel(0)*1.3;      // a stale first departure: the tram was still waiting at the terminus
    a[0]=d[0]-60;return{a,d,plan}};
  // ---------- GPS of every vehicle: GTFS-RT VehiclePositions, a small protobuf reader ----------
  const VEH='https://bdx.mecatran.com/utw/ws/gtfsfeed/vehicles/bordeaux?apiKey=opendata-bordeaux-metropole-flux-gtfs-rt',txt=new TextDecoder();
  const read=b=>{const v=new DataView(b.buffer,b.byteOffset,b.byteLength),o={};let i=0;const int=()=>{let n=0,m=1,c;do{c=b[i++];n+=(c&127)*m;m*=128}while(c&128);return n};
    while(i<b.length){const t=int(),f=Math.floor(t/8),w=t&7;let x;if(w===0)x=int();else if(w===1){x=v.getFloat64(i,true);i+=8}else if(w===5){x=v.getFloat32(i,true);i+=4}else if(w===2){const n=int();x=b.subarray(i,i+n);i+=n}else break;(o[f]||(o[f]=[])).push(x)}return o};
  const str=x=>x?txt.decode(x[0]):'',sub=x=>x?read(x[0]):{};
  const vehicles=async()=>{const c=new AbortController(),k=setTimeout(()=>c.abort(),12000);try{const r=await fetch(VEH,{signal:c.signal});if(!r.ok)throw Error(r.status);const m=read(new Uint8Array(await r.arrayBuffer()));
    return{at:sub(m[1])[3]?.[0],list:(m[2]||[]).map(e=>{const q=read(e);if(!q[4])return null;const p=sub(q[4]),t=sub(p[1]),g=sub(p[2]),h=sub(p[8]);return{id:str(h[1])||str(q[1]),label:str(h[2]),trip:str(t[1]),route:str(t[5]),dir:t[6]?.[0],lat:g[1]?.[0],lon:g[2]?.[0],bearing:g[3]?.[0],speed:g[5]?.[0],status:p[4]?.[0],at:p[5]?.[0],stop:str(p[7])}}).filter(Boolean)}}finally{clearTimeout(k)}};
  // next stops of one bus: names, expected times and delay, from the timetable of its line
  const bus=async(route,dir,trip)=>{const j=await(await fetch(`${BASE}&LineRef=bordeaux:Line:${route}:LOC&DirectionRef=${dir}&PreviewInterval=PT30M`)).json(),names={};let calls=null;
    for(const x of find(j,'EstimatedVehicleJourney')||[]){const c=(x.EstimatedCalls?.EstimatedCall||[]).map(c=>({stop:(c.StopPointRef?.value||'').split(':')[3],name:c.StopPointName?.[0]?.value||'',plan:sec(c.AimedArrivalTime||c.AimedDepartureTime),t:sec(c.ExpectedArrivalTime||c.ExpectedDepartureTime)}));c.forEach(q=>names[q.stop]=q.name);if((x.VehicleJourneyRef?.value||'').split(':').includes(trip))calls=c}
    return{names,calls}};
  // ---------- bus stops: the list, and the next passages at some platforms ----------
  const ROOT=BASE.split('estimated-timetable')[0],KEY=BASE.split('?')[1],code=x=>((x&&x.value)||'').split(':')[2]==='BP'?x.value.split(':')[3]:((x&&x.value)||'').split(':')[2];
  const stops=async()=>{const r=await fetch(`${ROOT}stoppoints-discovery.json?${KEY}`);if(!r.ok)throw Error(r.status);
    return(find(await r.json(),'AnnotatedStopPointRef')||[]).filter(s=>s.Lines?.length&&s.Location).map(s=>[code(s.StopPointRef),code(s.StopAreaRef)||code(s.StopPointRef),s.StopName?.value||'',s.Location.latitude,s.Location.longitude,s.Lines.map(code)])};
  const board=async pts=>{const q=await Promise.allSettled(pts.map(async n=>{const r=await fetch(`${ROOT}stop-monitoring.json?${KEY}&MonitoringRef=bordeaux:StopPoint:BP:${n}:LOC&PreviewInterval=PT60M&MaximumStopVisits=12`);if(!r.ok)throw Error(r.status);
      return(find(await r.json(),'MonitoredStopVisit')||[]).map(v=>{const j=v.MonitoredVehicleJourney||{},c=j.MonitoredCall||{},id=j.FramedVehicleJourneyRef?.DatedVehicleJourneyRef;
        return{line:code(j.LineRef),dest:j.DestinationName?.[0]?.value||'',trip:String(id?.value||id||'').split(':')[2]||'',off:c.DepartureStatus==='cancelled'||c.ArrivalStatus==='cancelled',t:sec(c.ExpectedDepartureTime||c.ExpectedArrivalTime||c.AimedDepartureTime||c.AimedArrivalTime)}}).filter(v=>v.t&&!v.off)}));
    const ok=q.filter(x=>x.status==='fulfilled');if(!ok.length)throw Error('stop');return ok.flatMap(x=>x.value)};
  return{stops,board,bus,vehicles,LINES:Object.keys(REF),one,parse,find,norm,place,times}})();
