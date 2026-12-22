// Télécharge les vrais bâtiments (IGN, BD TOPO) et les vrais arbres (Bordeaux Métropole),
// puis écrit deux petits fichiers binaires : ../batiments.bin et ../arbres.bin
// Lancer avec Node 18 ou plus récent, depuis n'importe quel dossier :  node ville.mjs
// Aucune clé, aucune installation. Licence des données : Licence Ouverte 2.0, sources à citer.
import {readFileSync,writeFileSync} from 'node:fs';
const ici=new URL('.',import.meta.url),D=JSON.parse(readFileSync(new URL('../tram-data.json',ici)));
const IGN=process.env.IGN||'https://data.geopf.fr/wfs/ows',BM=process.env.BM||'https://opendata.bordeaux-metropole.fr/api/explore/v2.1/catalog/datasets';
const OX=-.572,OY=44.841,KX=111320*Math.cos(44.84*Math.PI/180),KY=110574;         // même repère que la page
const m=([a,b])=>[(a-OX)*KX,(b-OY)*KY],geo=([x,y])=>[x/KX+OX,y/KY+OY];
const CENTRE=2600,VOIE=420,TUILE=500,MAX=70000;                                    // mètres, et nombre maximal de bâtiments
const voies=D.routes.flatMap(r=>r.path.map(m).flatMap((p,i,a)=>{if(!i)return[p];const q=a[i-1],n=Math.ceil(Math.hypot(p[0]-q[0],p[1]-q[1])/60);return Array.from({length:n},(_,k)=>[q[0]+(p[0]-q[0])*(k+1)/n,q[1]+(p[1]-q[1])*(k+1)/n])}));
const grille=new Map();voies.forEach(p=>{const k=Math.floor(p[0]/VOIE)+','+Math.floor(p[1]/VOIE);(grille.get(k)||grille.set(k,[]).get(k)).push(p)});
const loin=(x,y)=>{let d=1e9;const a=Math.floor(x/VOIE),b=Math.floor(y/VOIE);for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(const p of grille.get((a+i)+','+(b+j))||[])d=Math.min(d,Math.hypot(p[0]-x,p[1]-y));return d};
const pause=t=>new Promise(r=>setTimeout(r,t));
const lire=async(url,n=0)=>{try{const r=await fetch(url,{signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}catch(e){if(n>4)throw Error(e.message+' sur '+url);await pause(1500*(n+1));return lire(url,n+1)}};

// 1. bâtiments, par carrés de 1,5 km
const C=1500,cases=[];for(let x=-12000;x<7500;x+=C)for(let y=-9000;y<10500;y+=C){const c=Math.hypot(x+C/2,y+C/2)<CENTRE+C;if(c||voies.some(p=>p[0]>x-VOIE&&p[0]<x+C+VOIE&&p[1]>y-VOIE&&p[1]<y+C+VOIE))cases.push([x,y])}
const vus=new Set(),B=[];let recus=0;
const simple=p=>{const o=[];p.forEach((q,i)=>{const a=o.at(-1)||p.at(-1),b=p[(i+1)%p.length],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,d=Math.abs((q[0]-a[0])*(b[1]-a[1])-(q[1]-a[1])*(b[0]-a[0]))/l;if(d>.45)o.push(q)});return o.length>2?o:p};
const aire=p=>p.reduce((s,q,i)=>{const n=p[(i+1)%p.length];return s+q[0]*n[1]-n[0]*q[1]},0)/2;
for(const [n,[x,y]] of cases.entries()){const a=geo([x,y]),b=geo([x+C,y+C]);
  for(let debut=0;;debut+=5000){
    const u=`${IGN}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=5000&STARTINDEX=${debut}&SORTBY=cleabs&BBOX=${a[0].toFixed(5)},${a[1].toFixed(5)},${b[0].toFixed(5)},${b[1].toFixed(5)},EPSG:4326`;
    const j=await lire(u);recus+=j.features.length;
    for(const f of j.features){const q=f.properties,id=q.cleabs||f.id;if(vus.has(id)||q.construction_legere||!f.geometry)continue;vus.add(id);
      for(const poly of f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates){let p=poly[0].slice(0,-1).map(m);p=simple(p);let s=aire(p);if(Math.abs(s)<28||p.length>250)continue;if(s<0){p.reverse();s=-s}
        const cx=p.reduce((t,v)=>t+v[0],0)/p.length,cy=p.reduce((t,v)=>t+v[1],0)/p.length,c=Math.hypot(cx,cy),v=loin(cx,cy);if(c>CENTRE&&v>VOIE)continue;
        const an=parseInt(q.date_d_apparition)||0,u=q.usage_1||'';
        B.push({p,cx,cy,s,h:q.hauteur||5,toit:Math.max(0,(q.altitude_maximale_toit||0)-(q.altitude_minimale_toit||0)),
          genre:/Industriel|Agricole/.test(u)?3:/Commercial|Sportif/.test(u)?2:an>=1950?1:0,rang:Math.min(c/CENTRE,v/VOIE)})}}
    if(j.features.length<5000)break}
  process.stdout.write(`\rCarré ${n+1}/${cases.length}, ${B.length} bâtiments gardés   `)}
B.sort((a,b)=>a.rang-b.rang);if(B.length>MAX)B.length=MAX;
const t=b=>Math.floor(b.cx/TUILE)*1000+Math.floor(b.cy/TUILE);B.sort((a,b)=>t(a)-t(b));
// format : "RDG1", nombre (u32), puis par bâtiment : points u8, hauteur u8 (0,5 m), genre u8, toit u8 (0,25 m), points i16 x,y (0,5 m)
const buf=Buffer.alloc(8+B.reduce((s,b)=>s+4+b.p.length*4,0));buf.write('RDG1');buf.writeUInt32LE(B.length,4);let o=8;
for(const b of B){buf[o++]=b.p.length;buf[o++]=Math.min(255,Math.round(b.h*2));buf[o++]=b.genre;buf[o++]=Math.min(255,Math.round(b.toit*4));for(const q of b.p){buf.writeInt16LE(Math.round(q[0]*2),o);buf.writeInt16LE(Math.round(q[1]*2),o+2);o+=4}}
writeFileSync(new URL('../batiments.bin',ici),buf);
console.log(`\nbatiments.bin : ${B.length} bâtiments sur ${recus} reçus, ${(buf.length/1e6).toFixed(2)} Mo`);

// 2. arbres
try{const a=await lire(`${BM}/ec_arbre_p/exports/json?select=geo_point_2d,hauteur&where=${encodeURIComponent(`statut="VIVANT" and within_distance(geo_point_2d,geom'POINT(${OX} ${OY})',4500m)`)}`);
  let T=a.filter(q=>q.geo_point_2d).map(q=>[...m([q.geo_point_2d.lon,q.geo_point_2d.lat]),q.hauteur||8]);
  const pas=Math.max(1,T.length/22000);T=T.filter((_,i)=>Math.floor(i/pas)!==Math.floor((i-1)/pas));
  const c=Buffer.alloc(8+T.length*5);c.write('RDA1');c.writeUInt32LE(T.length,4);T.forEach(([x,y,h],i)=>{c.writeInt16LE(Math.round(x*2),8+i*5);c.writeInt16LE(Math.round(y*2),10+i*5);c[12+i*5]=Math.min(255,Math.round(h*4))});
  writeFileSync(new URL('../arbres.bin',ici),c);console.log(`arbres.bin : ${T.length} arbres sur ${a.length} reçus, ${(c.length/1e6).toFixed(2)} Mo`)}
catch(e){console.log('Arbres non récupérés (la page garde ses arbres générés) : '+e.message)}
