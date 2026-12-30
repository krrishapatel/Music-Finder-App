// Reads the notes out of a MIDI file. Times come out in seconds.
export function parseMidi(buf){const d=new DataView(buf.buffer,buf.byteOffset,buf.byteLength);let p=0;const str=n=>{let s='';for(let i=0;i<n;i++)s+=String.fromCharCode(d.getUint8(p++));return s};
if(str(4)!=='MThd')throw Error('no');const hl=d.getUint32(p);p+=4;const end=p+hl;p+=2;const nt=d.getUint16(p);p+=2;const div=d.getUint16(p);p=end;if(div&0x8000)throw Error('smpte');
const tracks=[],tempo=[];for(let t=0;t<nt&&p<d.byteLength-8;t++){if(str(4)!=='MTrk'){const l=d.getUint32(p);p+=4+l;continue}const len=d.getUint32(p);p+=4;const e=Math.min(p+len,d.byteLength);let time=0,rs=0,name='';const chans=new Map(),on=new Map();
const vl=()=>{let v=0,b;do{b=d.getUint8(p++);v=(v<<7)|(b&127)}while(b&128);return v};
while(p<e){time+=vl();let s=d.getUint8(p);if(s&128)p++;else s=rs;if(s===255){const ty=d.getUint8(p++),l=vl(),q=p;if(ty===3&&!name){name=str(Math.min(l,60))}if(ty===81)tempo.push([time,(d.getUint8(q)<<16)|(d.getUint8(q+1)<<8)|d.getUint8(q+2)]);p=q+l;if(ty===47)break;continue}if(s===240||s===247){const l=vl();p+=l;continue}rs=s;const h=s>>4,c=s&15,a=d.getUint8(p++);const b=h===12||h===13?0:d.getUint8(p++);
let C=chans.get(c);if(!C)chans.set(c,C={prog:0,notes:[]});if(h===12)C.prog=a;if(h===9&&b>0){on.set(c*128+a,[time,b])}else if(h===8||(h===9&&b===0)){const o=on.get(c*128+a);if(o){C.notes.push([o[0],time,a,o[1]]);on.delete(c*128+a)}}}
p=e;for(const[c,C]of chans)if(C.notes.length)tracks.push({name,ch:c,prog:C.prog,notes:C.notes.sort((x,y)=>x[0]-y[0]||y[2]-x[2])})}
tempo.sort((a,b)=>a[0]-b[0]);const sec=[];let lt=0,ls=0,us=500000;for(const[t,u]of tempo){ls+=(t-lt)*us/div/1e6;lt=t;us=u;sec.push([lt,ls,us])}
const toS=t=>{let a=[0,0,500000];let lo=0,hi=sec.length-1;while(lo<=hi){const m=(lo+hi)>>1;if(sec[m][0]<=t){a=sec[m];lo=m+1}else hi=m-1}return a[1]+(t-a[0])*a[2]/div/1e6};
for(const T of tracks)T.notes=T.notes.map(([a,b,k,v])=>({t:toS(a),d:Math.max(.03,toS(b)-toS(a)),p:k,v}));return tracks}
