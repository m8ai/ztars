import {geoContains,geoArea} from 'd3-geo';
import fs from 'fs';
// Aufruf: npm pack d3-celestial && tar xzf d3-celestial-*.tgz && npm i d3-geo && node build-data.mjs
const D='package/data/';
const J=f=>JSON.parse(fs.readFileSync(D+f));
const r2=x=>Math.round(x*100)/100;
const ra360=x=>r2(((x%360)+360)%360);
const clean=s=>(s||'').replace(/[  ‎]/g,' ').replace(/\s+/g,' ').trim();

// --- constellations
const cons=J('constellations.json').features.filter((f,i,a)=>a.findIndex(g=>g.id===f.id)===i);
const conIdx={}; cons.forEach((f,i)=>conIdx[f.id]=i);
const lines=J('constellations.lines.json').features;
const CON=cons.map(f=>{
  const p=f.properties;
  const ls=[];
  lines.filter(l=>l.id===f.id).forEach(l=>l.geometry.coordinates.forEach(seg=>{
    const a=[]; seg.forEach(([x,y])=>a.push(ra360(x),r2(y))); ls.push(a);}));
  return {id:f.id,de:clean(p.de),la:clean(p.la||p.name),gen:clean(p.gen),c:[ra360(f.geometry.coordinates[0]),r2(f.geometry.coordinates[1])],rank:+p.rank,l:ls};
});
// lookup grid 1deg, RLE per dec row (dec -89.5..89.5)
const bounds=J('constellations.bounds.json').features;
bounds.forEach(b=>{if(geoArea(b)>2*Math.PI){b.geometry.coordinates=b.geometry.coordinates.map(r=>r.slice().reverse());}});
const rows=[];
for(let d=0;d<180;d++){
  const dec=-89.5+d; const row=[];
  for(let r=0;r<360;r++){
    const ra=r+0.5; const lon=ra>180?ra-360:ra;
    let k=-1; for(const b of bounds){ if(geoContains(b,[lon,dec])){k=conIdx[b.id];break;} }
    if(k<0){ // fallback nearest previous
      k=row.length?row[row.length-1]:0; }
    row.push(k);
  }
  const rle=[]; for(let i=0;i<360;){let j=i;while(j<360&&row[j]===row[i])j++;rle.push(row[i],j-i);i=j;}
  rows.push(rle);
}
const conOf=(ra,dec)=>{const d=Math.min(179,Math.max(0,Math.floor(dec+90)));const r=Math.floor(((ra%360)+360)%360);let acc=0;const rl=rows[d];for(let i=0;i<rl.length;i+=2){acc+=rl[i+1];if(r<acc)return rl[i];}return 0;};

// --- stars
const DE_STAR={Vega:'Wega',Altair:'Atair',Arcturus:'Arktur',Capella:'Kapella',Procyon:'Prokyon',Betelgeuse:'Beteigeuze',Castor:'Kastor',Polaris:'Polarstern',Mizar:'Mizar',Alcor:'Alkor',Achernar:'Achernar',Canopus:'Canopus',Hadar:'Hadar',Acrux:'Acrux',Spica:'Spica',Rigil_Kentaurus:'Rigil Kentaurus'};
const names=J('starnames.json');
const st=J('stars.6.json').features.sort((a,b)=>a.properties.mag-b.properties.mag);
const S=[]; const INFO={};
st.forEach((f,i)=>{
  const [x,y]=f.geometry.coordinates; const ra=ra360(x),dec=r2(y);
  S.push(ra,dec,r2(f.properties.mag),r2(parseFloat(f.properties.bv)||0.6));
  const n=names[String(f.id)];
  let name=n?clean(n.de||n.name):''; if(DE_STAR[name])name=DE_STAR[name];
  if(n && n.name && DE_STAR[clean(n.name)]) name=DE_STAR[clean(n.name)];
  const desig=n?clean(n.desig||n.bayer||n.flam):'';
  const ci=conOf(ra,dec);
  INFO[i]=[name,desig,ci,f.id];
});
const infoArr=[]; for(let i=0;i<st.length;i++){const v=INFO[i]; infoArr.push(v[0],v[1],v[2]);}

// --- messier
const TYPE={snr:'Supernova-Überrest',pn:'Planetarischer Nebel',s:'Galaxie',sfr:'Galaxie',i:'Galaxie',e:'Galaxie',pos:'Sterngruppe',oc:'Offener Sternhaufen',gc:'Kugelsternhaufen',rn:'Reflexionsnebel'};
const NAME={M1:'Krebsnebel',M6:'Schmetterlingshaufen',M7:'Ptolemäus-Haufen',M8:'Lagunennebel',M11:'Wildentenhaufen',M13:'Herkules-Kugelsternhaufen',M16:'Adlernebel',M17:'Omeganebel',M20:'Trifidnebel',M24:'Kleine Sagittarius-Sternwolke',M27:'Hantelnebel',M31:'Andromeda-Galaxie',M33:'Dreiecksnebel',M42:'Orionnebel',M43:'De Mairans Nebel',M44:'Krippe (Praesepe)',M45:'Plejaden (Siebengestirn)',M51:'Whirlpool-Galaxie',M57:'Ringnebel',M63:'Sonnenblumen-Galaxie',M64:'Black-Eye-Galaxie',M73:'Vierer-Sterngruppe',M76:'Kleiner Hantelnebel',M77:'Cetus A',M81:'Bodes Galaxie',M82:'Zigarren-Galaxie',M83:'Südliche Feuerrad-Galaxie',M87:'Virgo A',M94:'Katzenaugen-Galaxie',M97:'Eulennebel',M101:'Feuerrad-Galaxie',M102:'Spindel-Galaxie',M104:'Sombrero-Galaxie'};
const m=J('messier.json').features.map(f=>{const p=f.properties;const [x,y]=f.geometry.coordinates;const t=p.type;
  let ty=TYPE[t]||'Objekt'; if(['M8','M16','M17','M20','M42','M43'].includes(f.id))ty='Gasnebel';
  const ra=ra360(x),dec=r2(y);
  return [f.id,ra,dec,p.mag||9,ty,NAME[f.id]||'',clean(p.desig),p.dim||'',conOf(ra,dec),t];});

// --- milky way: fibonacci sphere ~1.5deg
const mw=J('mw.json').features; const N=18000; const MW=[];
for(let i=0;i<N;i++){const y=1-2*(i+0.5)/N; const th=Math.PI*(3-Math.sqrt(5))*i;
  const dec=Math.asin(y)*180/Math.PI; let ra=((th*180/Math.PI)%360+360)%360; const lon=ra>180?ra-360:ra;
  let lv=0; for(let k=0;k<mw.length;k++){ if(geoContains(mw[k],[lon,dec])) lv=k+1; else if(k>=lv) break; }
  if(lv>0) MW.push(Math.round(ra*10)/10,Math.round(dec*10)/10,lv);
}
const out=`/* Generiert aus d3-celestial (BSD-3-Clause, Olaf Frohn) – siehe README */
window.Z=window.Z||{};
Z.STARS=${JSON.stringify(S)};
Z.STARINFO=${JSON.stringify(infoArr)};
Z.CONS=${JSON.stringify(CON)};
Z.CONGRID=${JSON.stringify(rows)};
Z.MESSIER=${JSON.stringify(m)};
Z.MILKYWAY=${JSON.stringify(MW)};
`;
fs.writeFileSync(process.argv[2] || 'sky-data.js', out);
console.log('stars',st.length,'mw',MW.length/3,'bytes',out.length);
console.log('Sirius con',CON[conOf(101.29,-16.7)].de,'Vega',CON[conOf(279.23,38.78)].de,'Polaris', CON[conOf(37.95,89.26)].de, 'Sigma Oct', CON[conOf(317,-88.9)].de);
