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
  return{LINES:Object.keys(REF),one,parse,find}})();
