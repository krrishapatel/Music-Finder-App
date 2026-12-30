// Finds the sung melody in a MIDI file: a mostly one-note-at-a-time line in singing range, helped by track names.
const YES=/melod|vocal|vocals|voice(?! ?ooh)|\bvox|sing|lyric|\blead ?(voc|line)?\b/i,NO=/bass|drum|string|pad|guitar|gtr|organ|piano|chord|back|bkg|harm|choir|aah|ooh|brass|horn|perc/i;
export function skyline(n){const o=[];for(const x of n){const l=o[o.length-1];if(l&&x.t-l.t<.04){if(x.p>l.p)l.p=x.p;continue}if(l&&l.t+l.d>x.t)l.d=x.t-l.t;o.push({t:x.t,d:x.d,p:x.p})}return o}
export function pick(T){let best=null;for(const k of T){if(k.ch===9||k.prog>=112||k.notes.length<40)continue;const n=k.notes;let ov=0,s=0;for(let i=1;i<n.length;i++)if(n[i].t<n[i-1].t+n[i-1].d-.08)ov++;const mono=1-ov/n.length;const m=skyline(n);if(m.length<40)continue;
let sum=0,rep=0,big=0,act=0;const ps=new Set();for(let i=0;i<m.length;i++){sum+=m[i].p;ps.add(m[i].p);act+=Math.min(m[i].d,1);if(i){const g=Math.abs(m[i].p-m[i-1].p);if(g===0)rep++;if(g>9)big++}}
const mean=sum/m.length,span=m[m.length-1].t-m[0].t,den=m.length/Math.max(1,act+span*.25);
s+=mono*3;if(mono<.6)s-=3;s-=Math.max(0,55-mean)*.25+Math.max(0,mean-80)*.2;s-=Math.max(0,rep/m.length-.45)*6;s-=big/m.length*8;s+=Math.min(ps.size,14)*.08;if(den>6)s-=2;s+=Math.min(1,span/100);
const nm=k.name;if(YES.test(nm)&&!NO.test(nm))s+=4;else if(NO.test(nm))s-=1.2;if(k.prog>=32&&k.prog<40)s-=5;if(k.prog>=52&&k.prog<=54)s+=.6;if(k.prog>=64&&k.prog<=79)s+=.7;if(k.ch===3)s+=.8;
if(!best||s>best.s)best={s,named:YES.test(nm)&&!NO.test(nm),notes:m}}return best}
