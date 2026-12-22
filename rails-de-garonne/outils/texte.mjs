// Transforme batiments.bin et arbres.bin en fichiers texte (base64) de 700 Ko au plus, et inversement.
//   node texte.mjs          : .bin vers ../transfert/*.txt
//   node texte.mjs retour   : ../transfert/*.txt vers .bin, avec contrôle
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';import {createHash} from 'node:crypto';
const ici=new URL('../',import.meta.url),D=new URL('transfert/',ici),sha=b=>createHash('sha256').update(b).digest('hex');
if(process.argv[2]!=='retour'){mkdirSync(D,{recursive:true});const L=[];
  for(const n of['batiments','arbres']){const b=readFileSync(new URL(n+'.bin',ici)),t=b.toString('base64');let i=0;for(let o=0;o<t.length;o+=700000)writeFileSync(new URL(`${n}-${i++}.txt`,D),t.slice(o,o+700000)+'\n');L.push(`${n} ${i} ${b.length} ${sha(b)}`)}
  writeFileSync(new URL('controle.txt',D),L.join('\n')+'\n');console.log(L.join('\n'),'\n'+readdirSync(D).join(' '))}
else for(const l of readFileSync(new URL('controle.txt',D),'utf8').trim().split('\n')){const[n,k,taille,h]=l.split(' ');if(!/^(batiments|arbres)$/.test(n))throw Error('nom inattendu');
  const b=Buffer.from(Array.from({length:+k},(_,i)=>readFileSync(new URL(`${n}-${i}.txt`,D),'utf8').trim()).join(''),'base64');if(b.length!==+taille||sha(b)!==h)throw Error(n+' abîmé pendant le transfert');writeFileSync(new URL(n+'.bin',ici),b);console.log(n+'.bin correct, '+b.length+' octets')}
