// Étend la ville à toutes les zones desservies par les bus (IGN BD TOPO, Bordeaux Métropole), Licence Ouverte.
// Écrit ../ville/X_Y.bin (carrés de 1 km, format RDG1, sans les bâtiments déjà dans batiments.bin), ../ville/index.json et ../ville/sol.json
// Lancement : node metropole.mjs (Node 18 ou plus). Tourne aussi chez GitHub : .github/workflows/metropole.yml
import {readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
const ici=new URL('.',import.meta.url),IGN='https://data.geopf.fr/wfs/ows',BM='https://opendata.bordeaux-metropole.fr/api/explore/v2.1/catalog/datasets';
const OX=-.572,OY=44.841,KX=111320*Math.cos(44.84*Math.PI/180),KY=110574,m=([a,b])=>[(a-OX)*KX,(b-OY)*KY],geo=([x,y])=>[x/KX+OX,y/KY+OY];
const X0=-16000,X1=12000,Y0=-13000,Y1=16000,C=1000,PRES=650,t0=Date.now();
const lire=async(u,n=0)=>{try{const r=await fetch(u,{signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}catch(e){if(n>5)throw Error(e.message+' sur '+u.slice(0,220));await new Promise(r=>setTimeout(r,2000*(n+1)));return lire(u,n+1)}};
const couche=async(nom,x,y,c)=>{const a=geo([x,y]),b=geo([x+c,y+c]),o=[];for(let d=0;;d+=5000){const j=await lire(`${IGN}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:${nom}&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=5000&STARTINDEX=${d}&SORTBY=cleabs&BBOX=${a[0].toFixed(5)},${a[1].toFixed(5)},${b[0].toFixed(5)},${b[1].toFixed(5)},EPSG:4326`);o.push(...j.features);if(j.features.length<5000)return o}};
const parallele=async(l,n,f)=>{let i=0;await Promise.all(Array.from({length:n},async()=>{while(i<l.length){const k=i++;await f(l[k],k)}}))};
const aire=p=>p.reduce((s,q,i)=>{const n=p[(i+1)%p.length];return s+q[0]*n[1]-n[0]*q[1]},0)/2;
const simple=p=>{const o=[];p.forEach((q,i)=>{const a=o.at(-1)||p.at(-1),b=p[(i+1)%p.length],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;if(Math.abs((q[0]-a[0])*(b[1]-a[1])-(q[1]-a[1])*(b[0]-a[0]))/l>.45)o.push(q)});return o.length>2?o:p};
const peucker=(p,e)=>{if(p.length<3)return p;const k=new Uint8Array(p.length);k[0]=k[p.length-1]=1;const s=[[0,p.length-1]];while(s.length){const[a,b]=s.pop(),A=p[a],B=p[b],l=Math.hypot(B[0]-A[0],B[1]-A[1]);let w=0,j=0;for(let i=a+1;i<b;i++){const q=p[i],d=l<.01?Math.hypot(q[0]-A[0],q[1]-A[1]):Math.abs((q[0]-A[0])*(B[1]-A[1])-(q[1]-A[1])*(B[0]-A[0]))/l;if(d>w){w=d;j=i}}if(w>e){k[j]=1;s.push([a,j],[j,b])}}return p.filter((_,i)=>k[i])};
const polys=g=>!g?[]:g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[],lignes=g=>!g?[]:g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:[];

// 1. zones desservies : à moins de 650 m d'un arrêt
const arrets=(await lire(`${BM}/sv_arret_p/exports/json?select=geo_point_2d`)).filter(a=>a.geo_point_2d).map(a=>m([a.geo_point_2d.lon,a.geo_point_2d.lat])),G=new Map();
arrets.forEach(p=>{const k=Math.floor(p[0]/PRES)+','+Math.floor(p[1]/PRES);(G.get(k)||G.set(k,[]).get(k)).push(p)});
const pres=(x,y)=>{const a=Math.floor(x/PRES),b=Math.floor(y/PRES);for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(const p of G.get((a+i)+','+(b+j))||[])if(Math.hypot(p[0]-x,p[1]-y)<PRES)return true;return false};
const cases=[];for(let x=X0;x<X1;x+=C)for(let y=Y0;y<Y1;y+=C)if(arrets.some(p=>p[0]>x-PRES&&p[0]<x+C+PRES&&p[1]>y-PRES&&p[1]<y+C+PRES))cases.push([x,y]);
console.log(`${arrets.length} arrêts, ${cases.length} carrés de 1 km`);

// 2. bâtiments, sauf ceux que la page a déjà
const deja=new Set();{const b=readFileSync(new URL('../batiments.bin',ici));let o=8;for(let i=b.readUInt32LE(4);i>0;i--){const n=b[o];deja.add(b.readInt16LE(o+4)+','+b.readInt16LE(o+6)+','+n);o+=4+n*4}}
const vus=new Set(),T=new Map();let recus=0,total=0;
await parallele(cases,5,async([x,y])=>{for(const f of await couche('batiment',x,y,C)){recus++;const q=f.properties,id=q.cleabs||f.id;if(vus.has(id)||q.construction_legere||!f.geometry)continue;vus.add(id);
  for(const poly of polys(f.geometry)){let p=simple(poly[0].slice(0,-1).map(m)),s=aire(p);if(Math.abs(s)<28||p.length>250)continue;if(s<0){p.reverse();s=-s}
    const cx=p.reduce((t,v)=>t+v[0],0)/p.length,cy=p.reduce((t,v)=>t+v[1],0)/p.length;if(!pres(cx,cy)||p.some(v=>Math.abs(v[0])>16300||Math.abs(v[1])>16300)||deja.has(Math.round(p[0][0]*2)+','+Math.round(p[0][1]*2)+','+p.length))continue;
    const an=parseInt(q.date_d_apparition)||0,u=q.usage_1||'',k=Math.floor(cx/C)+'_'+Math.floor(cy/C);
    (T.get(k)||T.set(k,[]).get(k)).push({p,s,h:q.hauteur||5,toit:Math.max(0,(q.altitude_maximale_toit||0)-(q.altitude_minimale_toit||0)),g:/Industriel|Agricole/.test(u)?3:/Commercial|Sportif/.test(u)?2:an>=1950?1:0})}}});
const out=new URL('../ville/',ici);rmSync(out,{recursive:true,force:true});mkdirSync(out);const index={};let octets=0,gros=0;
for(const[k,B]of T){B.sort((a,b)=>b.s*b.h-a.s*a.h);const b=Buffer.alloc(8+B.reduce((s,v)=>s+4+v.p.length*4,0));b.write('RDG1');b.writeUInt32LE(B.length,4);let o=8;
  for(const v of B){b[o++]=v.p.length;b[o++]=Math.min(255,Math.round(v.h*2));b[o++]=v.g;b[o++]=Math.min(255,Math.round(v.toit*4));for(const q of v.p){b.writeInt16LE(Math.round(q[0]*2),o);b.writeInt16LE(Math.round(q[1]*2),o+2);o+=4}}
  writeFileSync(new URL(k+'.bin',out),b);index[k]=B.length;total+=B.length;octets+=b.length;gros=Math.max(gros,b.length)}
writeFileSync(new URL('index.json',out),JSON.stringify(index));
console.log(`${total} bâtiments ajoutés sur ${recus} reçus, ${T.size} fichiers, ${(octets/1e6).toFixed(2)} Mo, plus gros ${(gros/1e3).toFixed(0)} Ko`);

// 3. le sol : eau, bois, rues principales, par carrés de 3 km
const S={eau:[],bois:[],rues:[]},K=3000,sol=[];for(let x=X0;x<X1;x+=K)for(let y=Y0;y<Y1;y+=K)sol.push([x,y]);const ids=new Set(),neuf=f=>{const i=f.properties.cleabs||f.id;return!ids.has(i)&&ids.add(i)},plat=p=>p.flatMap(q=>[Math.round(q[0]),Math.round(q[1])]);const natures={};
await parallele(sol,4,async([x,y])=>{
  for(const f of await couche('surface_hydrographique',x,y,K))if(neuf(f))for(const g of polys(f.geometry)){const p=peucker(g[0].map(m),5);if(Math.abs(aire(p))>2500&&p.length>3)S.eau.push(plat(p.slice(0,-1)))}
  if(!arrets.some(p=>p[0]>x-1500&&p[0]<x+K+1500&&p[1]>y-1500&&p[1]<y+K+1500))return;
  for(const f of await couche('zone_de_vegetation',x,y,K))if(neuf(f)){const n=f.properties.nature||'';natures[n]=(natures[n]||0)+1;if(/Vigne|Verger|Haie/i.test(n))continue;for(const g of polys(f.geometry)){const p=peucker(g[0].map(m),9);if(Math.abs(aire(p))>6000&&p.length>3)S.bois.push(plat(p.slice(0,-1)))}}
  for(const f of await couche('troncon_de_route',x,y,K))if(neuf(f)){const q=f.properties,i=parseInt(q.importance)||9;if(i>4||(q.position_par_rapport_au_sol||'0')<'0')continue;for(const l of lignes(f.geometry))S.rues.push([i,...plat(peucker(l.map(m),2.5))])}});
// recolle les tronçons bout à bout pour alléger
{const bout=new Map(),cle=(r,a)=>r[0]+':'+(a?r[1]+','+r[2]:r.at(-2)+','+r.at(-1));S.rues.sort((a,b)=>b.length-a.length);const R=new Set(S.rues);for(const r of S.rues)for(const a of[0,1]){const k=cle(r,a);(bout.get(k)||bout.set(k,[]).get(k)).push(r)}
 const inv=r=>{const o=[r[0]];for(let i=r.length-2;i>0;i-=2)o.push(r[i],r[i+1]);return o},fini=[];while(R.size){let r=R.values().next().value;R.delete(r);for(let tour=0;tour<2;tour++){for(;;){const k=cle(r,0),c=(bout.get(k)||[]).filter(v=>R.has(v));if(c.length!==1)break;const v=c[0];R.delete(v);const w=cle(v,1)===k?v:inv(v);r=[...r,...w.slice(3)]}r=inv(r)}const pts=[];for(let i=1;i<r.length;i+=2)pts.push([r[i],r[i+1]]);fini.push([r[0],...plat(peucker(pts,2.5))])}S.rues=fini}
const js=JSON.stringify(S);writeFileSync(new URL('sol.json',out),js);
console.log(`sol.json : ${S.eau.length} plans d'eau, ${S.bois.length} bois, ${S.rues.length} rues, ${(js.length/1e6).toFixed(2)} Mo`);console.log(JSON.stringify(natures));console.log(`${Math.round((Date.now()-t0)/1000)} s`);
