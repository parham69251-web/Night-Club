// NIGHT CLUB server — no dependencies. Run: BOT_TOKEN=xxx node server.js
const http=require('http'),fs=require('fs'),crypto=require('crypto');
const WELCOME='🌙 به NIGHT CLUB خوش آمدی!\n\nکارتل خودت را بساز، گاوصندوق‌ها را باز کن و به رقیب‌ها حمله کن.\n\nبرای شروع دکمه زیر را بزن 👇';
const TOKEN=process.env.BOT_TOKEN||'',PORT=process.env.PORT||3000;
let db={},CART={};
try{db=JSON.parse(fs.readFileSync('db.json','utf8'))}catch(e){}
try{CART=JSON.parse(fs.readFileSync('cartels.json','utf8'))}catch(e){}
let dirty=false;
setInterval(()=>{if(dirty){fs.writeFileSync('db.json',JSON.stringify(db));fs.writeFileSync('cartels.json',JSON.stringify(CART));dirty=false}},5000);
const HEISTS={};let hid=0;
function auth(init){
  if(!init||!TOKEN)return null;
  const p=new URLSearchParams(init),h=p.get('hash');p.delete('hash');
  const s=[...p.entries()].sort((a,b)=>a[0]<b[0]?-1:1).map(([k,v])=>k+'='+v).join('\n');
  const key=crypto.createHmac('sha256','WebAppData').update(TOKEN).digest();
  if(crypto.createHmac('sha256',key).update(s).digest('hex')!==h)return null;
  if(Date.now()/1000-Number(p.get('auth_date'))>86400)return null;
  try{return JSON.parse(p.get('user'))}catch(e){return null}
}
const num=(x,m)=>Math.max(0,Math.min(m,Math.floor(Number(x))||0));
const obj=(o,keys,m)=>Object.fromEntries(keys.map(k=>[k,num(o&&o[k],m)]));
const nm=id=>db[id]?db[id].name:'?';
function upsert(u,b){
  const r=db[u.id]||(db[u.id]={id:u.id,pending:[],raidAt:0,heistAt:0,nc:0,bank:0,lv:1,wp:0,cartel:''});
  r.name=[u.first_name,u.last_name].filter(Boolean).join(' ').slice(0,32);
  r.un=u.username||'';r.ph=u.photo_url||'';r.seen=Date.now();
  if(b&&b.nc!==undefined){r.nc=num(b.nc,1e9);r.bank=num(b.bank,1e9);r.lv=num(b.lv,999)||1;r.wp=num(b.wp,3);
    r.sk=obj(b.sk,['pow','spd','def','loot'],99);r.gear=obj(b.gear,['pick','shield','bag'],5)}
  r.sk=r.sk||{pow:0,spd:0,def:0,loot:0};r.gear=r.gear||{pick:0,shield:0,bag:0};
  dirty=true;return r;
}
function findTarget(t){
  t=String(t||'').trim();if(db[t])return db[t];
  const s=t.replace('@','').toLowerCase();
  return Object.values(db).find(p=>p.un&&p.un.toLowerCase()===s);
}
function raid(a,t){
  if(Date.now()-a.raidAt<60000)return{err:'حمله بعدی هنوز آماده نیست'};
  a.raidAt=Date.now();
  const str=Math.min(9,Math.floor(t.lv/2)+t.sk.def);
  const ch=Math.max(.15,Math.min(.85,.5+a.sk.pow*.05+a.wp*.05+a.lv*.01-str*.04));
  if(Math.random()<ch){
    const raw=Math.min(t.nc*(.05+Math.random()*.07)*(1+a.sk.loot*.1+a.gear.bag*.1),300+a.lv*100);
    const got=Math.round(raw*(1-Math.min(.7,t.sk.def*.08+t.gear.shield*.1)));
    t.nc-=got;t.pending.push({by:a.name,loss:got});
    return{ok:true,gain:got,name:t.name};
  }
  return{ok:false,loss:Math.min(50,Math.round(a.nc*.03)),name:t.name};
}
const inHeist=id=>Object.values(HEISTS).find(h=>h.members.includes(id));
function runHeist(h){
  const ms=h.members.map(i=>db[i]).filter(Boolean);
  const busy=ms.find(m=>Date.now()-(m.heistAt||0)<300000);
  if(busy)return{err:busy.name+' هنوز در انتظار سرقت بعدی است'};
  const pw=ms.reduce((s,m)=>s+m.sk.pow*.03+m.wp*.04+m.lv*.01,0);
  const ok=Math.random()<Math.min(.8,.3+pw);
  const share=Math.round((1500+ms.length*1000)/ms.length);
  ms.forEach(m=>{
    m.heistAt=Date.now();
    const d=ok?share:-Math.min(150,Math.round(m.nc*.05));
    m.nc=Math.max(0,m.nc+d);
    m.pending.push({msg:ok?'🏆 سرقت بانک موفق بود! +'+share+' NC':'❌ سرقت بانک لو رفت! '+d+' NC',delta:d});
  });
  delete HEISTS[h.id];return{ok:true};
}
http.createServer((req,res)=>{
  if(req.method==='GET'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    return res.end(fs.readFileSync(__dirname+'/nightclub-telegram.html'));
  }
  let body='';req.on('data',c=>{body+=c;if(body.length>1e5)req.destroy()});
  req.on('end',()=>{
    const send=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
    let b={};try{b=JSON.parse(body||'{}')}catch(e){}
    if(req.url==='/webhook'){
      const m=b.message;
      if(m&&m.text&&m.text.startsWith('/start')&&TOKEN){
        fetch('https://api.telegram.org/bot'+TOKEN+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({chat_id:m.chat.id,text:WELCOME,reply_markup:{inline_keyboard:[[{text:'🎮 ورود به بازی',web_app:{url:'https://'+req.headers.host}}]]}})}).catch(()=>{});
      }
      return send(200,{ok:true});
    }
    const u=auth(req.headers['x-init']);
    if(!u)return send(401,{err:'ورود نامعتبر؛ بازی را از داخل تلگرام باز کن'});
    const r=upsert(u,b),p=req.url;
    if(p==='/api/sync'){
      const events=r.pending;r.pending=[];
      for(const k in HEISTS)if(Date.now()-HEISTS[k].at>600000)delete HEISTS[k];
      const players=Object.values(db).sort((x,y)=>(y.nc+y.bank)-(x.nc+x.bank)).slice(0,30)
        .map(q=>({id:q.id,name:q.name,un:q.un,ph:q.ph,lv:q.lv,w:q.nc+q.bank}));
      const c=r.cartel&&CART[r.cartel];
      return send(200,{events,players,
        cartel:c?{name:c.name,members:c.members.map(nm)}:null,
        cartels:Object.values(CART).filter(x=>x.members.length<20).sort((x,y)=>y.members.length-x.members.length).slice(0,10).map(x=>({name:x.name,n:x.members.length})),
        heists:Object.values(HEISTS).map(h=>({id:h.id,owner:nm(h.owner),members:h.members.map(nm),joined:h.members.includes(u.id),mine:h.owner===u.id}))});
    }
    if(p==='/api/raid'){
      const t=findTarget(b.target);
      if(!t||t.id===r.id)return send(400,{err:'بازیکنی با این ID یا یوزرنیم پیدا نشد'});
      return send(200,raid(r,t));
    }
    if(p==='/api/heist/create'){
      if(inHeist(u.id))return send(200,{err:'در یک لابی دیگر هستی'});
      const id=++hid;HEISTS[id]={id,owner:u.id,members:[u.id],at:Date.now()};return send(200,{ok:true});
    }
    if(p==='/api/heist/join'){
      const h=HEISTS[b.id];
      if(!h)return send(200,{err:'لابی پیدا نشد'});
      if(inHeist(u.id))return send(200,{err:'در یک لابی دیگر هستی'});
      if(h.members.length>=5)return send(200,{err:'لابی پر است'});
      h.members.push(u.id);return send(200,{ok:true});
    }
    if(p==='/api/heist/start'){
      const h=HEISTS[b.id];
      if(!h||h.owner!==u.id)return send(200,{err:'لابی پیدا نشد'});
      if(h.members.length<2)return send(200,{err:'حداقل ۲ نفر لازم است'});
      return send(200,runHeist(h));
    }
    if(p==='/api/cartel/create'){
      const name=String(b.name||'').trim().slice(0,20),key=name.toLowerCase();
      if(!name)return send(200,{err:'نام نامعتبر'});
      if(r.cartel)return send(200,{err:'از قبل عضو یک کارتل هستی'});
      if(CART[key])return send(200,{err:'این نام گرفته شده'});
      if(r.nc<500)return send(200,{err:'موجودی کافی نیست'});
      r.nc-=500;CART[key]={name,owner:u.id,members:[u.id]};r.cartel=key;dirty=true;return send(200,{ok:true});
    }
    if(p==='/api/cartel/join'){
      const key=String(b.name||'').toLowerCase(),c=CART[key];
      if(!c)return send(200,{err:'کارتل پیدا نشد'});
      if(r.cartel)return send(200,{err:'از قبل عضو یک کارتل هستی'});
      if(c.members.length>=20)return send(200,{err:'کارتل پر است'});
      c.members.push(u.id);r.cartel=key;dirty=true;return send(200,{ok:true});
    }
    if(p==='/api/cartel/leave'){
      const c=CART[r.cartel];
      if(c){c.members=c.members.filter(i=>i!==u.id);if(!c.members.length)delete CART[r.cartel];else if(c.owner===u.id)c.owner=c.members[0]}
      r.cartel='';dirty=true;return send(200,{ok:true});
    }
    send(404,{err:'not found'});
  });
}).listen(PORT,()=>console.log('NIGHT CLUB on :'+PORT));
