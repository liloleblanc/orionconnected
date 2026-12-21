'use strict';
// THE ROW COLOURS AS THEY WERE APPROVED: the rules of the try-out, as they were
// looked at. Not part of any page. settings-site/public/colours.js says the
// same thing in readable words, and tests/settings-colours.test.js holds its
// colours equal to these, logo by logo.
// colour sums (OKLCH: same steps look the same to the eye)
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255), lin=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4, gam=v=>v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055;
const toL=h=>{const[r,g,b]=rgb(h).map(lin),l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);const L=.2104542553*l+.793617785*m-.0040720468*s,A=1.9779984951*l-2.428592205*m+.4505937099*s,B=.0259040371*l+.7827717662*m-.808675766*s;return[L,Math.hypot(A,B),Math.atan2(B,A)*180/Math.PI]};
const raw=(L,C,H)=>{const a=C*Math.cos(H*Math.PI/180),b=C*Math.sin(H*Math.PI/180),l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;return[4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s]};
const hex=(L,C,H)=>{let c=raw(L,C,H);while(C>0&&c.some(v=>v<-.0005||v>1.0005)){C-=.004;c=raw(L,Math.max(C,0),H)}return'#'+c.map(v=>Math.round(gam(Math.min(1,Math.max(0,v)))*255).toString(16).padStart(2,'0')).join('')};
const lum=h=>{const[r,g,b]=rgb(h).map(lin);return .2126*r+.7152*g+.0722*b}, con=(a,b)=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const ink=b=>con('#ffffff',b)>=4.5||con('#ffffff',b)>con('#0b1b2c',b)?'#ffffff':'#0b1b2c';
const code=b=>{const[,C,H]=toL(b),light=ink(b)==='#ffffff';return hex(light?.87:.36,Math.min(C+.03,.09),H)};
const plan=(odd,even,head,words,strip)=>({odd,even,head,words,strip});
const USUAL=plan('#1e7eb8','#2da4c4','#0d4d8b');
const hue=h=>(toL(h)[2]+360)%360, apart=(a,b)=>{const d=Math.abs(a-b)%360;return d>180?360-d:d};
// a red, orange or yellow row would read as Cancelled, Final call or Delayed
const statusLike=h=>{const[,C]=toL(h),x=hue(h);return C>.05&&(x<125||x>335)};
const nearStatus=h=>{const x=hue(h);return statusLike(h)||(!(toL(h)[1]<.035)&&(x<135||x>320))};
const grey=h=>toL(h)[1]<.035;
const nameOf=H=>H<175?'Green':H<215?'Teal':H<268?'Blue':H<305?'Purple':'Plum';
// the lightest step of a hue on which white still reads at 4.5 to 1
const deep=(L,C,H)=>{let h=hex(L,C,H);while(con('#ffffff',h)<4.6&&L>.1)h=hex(L-=.01,C,H);return h};
const titles=h=>con(ink(h),h)>=4.5?h:deep(toL(h)[0],toL(h)[1],hue(h));
const once=o=>o.filter((x,i)=>o.findIndex(y=>y[0]===x[0])===i);
const RYB=[0,8,17,26,34,41,48,54,60,81,103,123,138,155,171,187,204,219,234,251,267,282,298,329,360];
const hslHue=h=>{const[r,g,b]=rgb(h),M=Math.max(r,g,b),m=Math.min(r,g,b),d=M-m;if(!d)return 0;const x=M===r?(g-b)/d:M===g?2+(b-r)/d:4+(r-g)/d;return(x*60+360)%360};
const toWheel=h=>{for(let i=0;i<24;i++)if(h<=RYB[i+1])return i*15+15*(h-RYB[i])/(RYB[i+1]-RYB[i]);return 0};
const fromWheel=w=>{w=(w+360)%360;const i=Math.min(23,Math.floor(w/15));return RYB[i]+(RYB[i+1]-RYB[i])*(w-i*15)/15};
const hsl=(h,s,l)=>{const f=n=>{const k=(n+h/30)%12;return l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1))};return'#'+[0,8,4].map(n=>Math.round(f(n)*255).toString(16).padStart(2,'0')).join('')};
const wheelOf=h=>toWheel(hslHue(h));
const opposite=h=>hsl(fromWheel(wheelOf(h)+180),.9,.54);
const WORD=w=>['Red','Orange','Yellow','Green','Teal','Blue','Purple','Pink'][w<20||w>=350?0:w<78?1:w<138?2:w<196?3:w<222?4:w<272?5:w<322?6:7];
// a small touch of a colour, light or deep enough to read on its row
const red=c=>{const h=hslHue(c);return toL(c)[1]>.13&&(h>342||h<14)};   // Cancelled on a flight board: never an accent
const readable=(c,b)=>{let[L,C]=toL(c);const H=hue(c),up=lum(b)<.2;L=Math.min(.98,Math.max(.06,L));for(;;){let l=L,h=hex(l,C,H);while(con(h,b)<4.6&&l>.05&&l<.99){l+=up?.01:-.01;h=hex(l,C,H)}if(!red(h)||C<.03)return h;C-=.01}};
const pair=(H,C,a,b)=>[deep(a,C,H),deep(b,C,H)];
const at=(w,s,l)=>hsl(fromWheel(w),s,l);
const allowed=c=>!grey(c)&&!nearStatus(c);                       // may fill a row
const soft=c=>at(wheelOf(c),.72,.8), guard=c=>red(c)?soft(c):c;
const several=list=>{const out=[];for(const c of list)if(!grey(c)&&out.every(o=>apart(wheelOf(o),wheelOf(c))>25))out.push(c);return out};
const rowsOf=(c,a,b,k=1)=>pair(hue(c),Math.min(toL(c)[1],.15)*k,a,b), word=c=>WORD(wheelOf(c)).toLowerCase();
const cap=t=>t[0].toUpperCase()+t.slice(1), QUIET=['#0c1219','#1a232e'];
const REDNOTE='Red means Cancelled on a flight board, so it is only a soft touch here.', WARMNOTE='Red, orange and yellow rows would look like Cancelled, Final call or Delayed. So this colour is a touch, and the rows stay quiet.';
// one colour leads the rows (the cool one), the other is a touch
const lit=(rows,t,t2,wheel)=>({...plan(...rows,rows[0]),touch:t,touch2:t2||t,line:[t],wheel});
const shades=c=>allowed(c)?[['Brighter','',{...plan(...rowsOf(c,.37,.55),deep(.3,Math.min(toL(c)[1],.15),hue(c))),wheel:[c]}],['Darker','',{...plan(...rowsOf(c,.26,.34,.8),deep(.4,Math.min(toL(c)[1],.15),hue(c))),wheel:[c]}]]:[['Quiet rows','',{...lit(QUIET,guard(c),0,[c]),note:WARMNOTE}]];
const neighbours=c=>{if(!allowed(c))return[];const w=wheelOf(c),n=[w+25,w-25].map(x=>at(x,.75,.42)).filter(allowed).sort((a,b)=>(word(a)===word(c))-(word(b)===word(c)))[0];if(!n)return[];return[[cap(word(c))+(word(n)===word(c)?' and the '+word(n)+' beside it':' and '+word(n)),'Side by side on the wheel',{...plan(rowsOf(c,.36,.4)[0],rowsOf(n,.4,.46)[1],deep(.26,Math.min(toL(c)[1],.12),hue(c))),wheel:[c,n]}]]};
const opposites=c=>{const o=at(wheelOf(c)+180,.9,.56),lead=allowed(c)?c:o,other=lead===c?o:c,rows=allowed(lead)?rowsOf(lead,.27,.36,.85):QUIET,w=wheelOf(other),full=at(w,.92,.58),name=cap(word(lead))+' with ',note=red(full)?REDNOTE:'';
 const two=[at(w-30,.9,.62),at(w+30,.9,.6)].map(guard);
 return[...(note?[]:[[name+word(other),'Strongest contrast',lit(rows,full,0,[lead,full])]]),[name+'soft '+word(other),'Calmer',{...lit(rows,soft(other),0,[lead,soft(other)]),note}],['Split','The two beside '+word(other),{...lit(rows,two[0],two[1],[lead,...two]),note:''}]]};
const waysFor=(logo,own,pick={})=>{
 const all=several(logo),leads=all.filter(allowed),strip=logo.filter(c=>!grey(c)),from=leads.length?leads:all;
 const lead=from.includes(pick.lead)?pick.lead:from[0],accents=all.filter(c=>!red(c)),acc=accents.includes(pick.acc)?pick.acc:accents.find(c=>c!==lead)||accents[0]||all[0],one=pick.one||logo[0];
 const next=leads.find(c=>c!==lead),base=leads.find(c=>c!==acc),same=!base&&leads[0];
 const match=lead?[...shades(lead),...neighbours(lead),...(next?[[cap(word(lead))+' and '+word(next),'Two colours of the logo',{...plan(rowsOf(lead,.36,.4)[0],rowsOf(next,.36,.44)[1],'#0f1726'),wheel:[lead,next]}]]:[])]:[['Quiet rows','This logo has no colour',plan(...QUIET,'#2a3542')]];
 const on=(name,rows,head,t)=>[name,'',{...plan(...rows,head),touch:t,touch2:t,line:strip.length>1&&all.length>1?strip:[t],parts:[rows[1],head,t]}];
 const a=acc&&guard(acc),accent=a?[on('On dark rows',QUIET,'#0c1219',a),on('On light rows',['#f5f8fb','#e2eaf2'],'#ffffff',a),...(base||same?[on('On '+word(base||same)+' rows',rowsOf(base||same,.27,.35,.7),deep(.19,.07,hue(base||same)),same?at(wheelOf(same),.85,.68):a)]:[])]:[];
 return[
  {id:'match',name:'Match the logo',say:'Shades of the logo’s own colour',ask:'Shades of one colour, or two that sit side by side.',dots:leads,dot:lead,key:'lead',which:'Which logo colour?',opts:once(match)},
  {id:'complement',name:'Complement the logo',say:'The opposite colour on the colour wheel',ask:'Opposites stand out the most. One leads, the other is only a touch.',dots:from,dot:lead,key:'lead',which:'Which logo colour?',opts:lead?once(opposites(lead)):[]},
  {id:'accent',name:'Accent the logo',say:'Quiet rows with small pops of one logo colour',ask:'About 60% rows, 30% titles and band, 10% accent.',dots:accents,dot:acc,key:'acc',which:'Which logo colour is the accent?',opts:accent,note:acc&&red(acc)?REDNOTE:''},
  {id:'one',name:'One colour, the rest matched',say:'You pick one, I find the others',ask:'Pick any colour, then how to match it.',dots:all,dot:one,key:'one',free:true,which:'Which colour?',opts:once([...shades(one),...neighbours(one),...(grey(one)?[]:opposites(one).slice(0,1))])},
  {id:'own',name:'My own colours',say:'Every colour by hand',look:()=>plan(own.odd,own.even,own.head,own.words)}
 ].filter(w=>!w.opts||w.opts.length);
};
module.exports = { waysFor, readable, con, ink, code, statusLike, toL, hue, apart, red, USUAL };
