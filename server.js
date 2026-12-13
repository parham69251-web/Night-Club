// NIGHT CARTEL server — no dependencies. Run: BOT_TOKEN=xxx node server.js
const http=require('http'),fs=require('fs'),crypto=require('crypto');
const TOKEN=process.env.BOT_TOKEN||'',PORT=process.env.PORT||3000,DB='db.json';
let db={};try{db=JSON.parse(fs.readFileSync(DB,'utf8'))}catch(e){}
let dirty=false;setInterval(()=>{if(dirty){fs.writeFileSync(DB,JSON.stringify(db));dirty=false}},5000);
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
function upsert(u,b){
  const r=db[u.id]||(db[u.id]={id:u.id,pending:[],raidAt:0,nc:0,bank:0,lv:1});
  r.name=[u.first_name,u.last_name].filter(Boolean).join(' ').slice(0,32);
  r.un=u.username||'';r.ph=u.photo_url||'';r.seen=Date.now();
  if(b){r.nc=num(b.nc,1e9);r.bank=num(b.bank,1e9);r.lv=num(b.lv,999)||1;
    r.sk=obj(b.sk,['pow','spd','def','loot'],99);r.gear=obj(b.gear,['pick','shield','bag'],5)}
  r.sk=r.sk||{pow:0,spd:0,def:0,loot:0};r.gear=r.gear||{pick:0,shield:0,bag:0};
  dirty=true;return r;
}
function raid(a,t){
  if(Date.now()-a.raidAt<60000)return{err:'حمله بعدی هنوز آماده نیست'};
  a.raidAt=Date.now();
  const str=Math.min(9,Math.floor(t.lv/2)+t.sk.def);
  const ch=Math.max(.15,Math.min(.85,.5+a.sk.pow*.05+a.lv*.01-str*.04));
  if(Math.random()<ch){
    const raw=Math.min(t.nc*(.05+Math.random()*.07)*(1+a.sk.loot*.1+a.gear.bag*.1),300+a.lv*100);
    const got=Math.round(raw*(1-Math.min(.7,t.sk.def*.08+t.gear.shield*.1)));
    t.nc-=got;t.pending.push({by:a.name,loss:got});
    return{ok:true,gain:got,name:t.name};
  }
  return{ok:false,loss:Math.min(50,Math.round(a.nc*.03)),name:t.name};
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
    const u=auth(req.headers['x-init']);
    if(!u)return send(401,{err:'ورود نامعتبر؛ بازی را از داخل تلگرام باز کن'});
    if(req.url==='/api/sync'){
      const r=upsert(u,b),events=r.pending;r.pending=[];
      const players=Object.values(db).sort((x,y)=>(y.nc+y.bank)-(x.nc+x.bank)).slice(0,30)
        .map(p=>({id:p.id,name:p.name,un:p.un,ph:p.ph,lv:p.lv,w:p.nc+p.bank}));
      return send(200,{events,players});
    }
    if(req.url==='/api/raid'){
      const a=upsert(u,b),t=db[b.target];
      if(!t||t.id===a.id)return send(400,{err:'هدف نامعتبر است'});
      return send(200,raid(a,t));
    }
    send(404,{err:'not found'});
  });
}).listen(PORT,()=>console.log('NIGHT CARTEL on :'+PORT));
