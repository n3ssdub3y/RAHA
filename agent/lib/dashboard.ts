/** Self-contained live dashboard page. Polls /eve/v1/kitchen/dashboard.json every 2 s; new tickets slide in and ping. */
export const DASHBOARD_HTML = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RAHA · Kitchen</title>
<style>
:root{--bg:#14110d;--panel:#1d1913;--line:#332c21;--ink:#f3ece0;--mute:#9b9181;--accent:#f08a3c;--ok:#6fcf8f;--bad:#ff6b5e;--warn:#f2c14e}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 system-ui,Segoe UI,sans-serif}
header{display:flex;align-items:center;gap:18px;padding:14px 22px;border-bottom:1px solid var(--line);flex-wrap:wrap}
h1{font-size:18px;margin:0;letter-spacing:.04em}h1 b{color:var(--accent)}
.stat{padding:4px 12px;border:1px solid var(--line);border-radius:999px;color:var(--mute)}.stat b{color:var(--ink);font-size:16px}
.live{margin-left:auto;color:var(--mute);font-size:13px}.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--ok);margin-right:6px;animation:p 2s infinite}
@keyframes p{50%{opacity:.3}}
.strip{display:flex;gap:10px;padding:10px 22px;flex-wrap:wrap;border-bottom:1px solid var(--line);min-height:46px;align-items:center}
.tag{padding:3px 10px;border-radius:6px;font-size:13px}.out{background:#3a1d1a;color:var(--bad)}.low{background:#3a301a;color:var(--warn)}.apr{background:#2c2440;color:#c4a8ff}
main{display:grid;grid-template-columns:repeat(4,minmax(220px,1fr)) 300px;gap:14px;padding:16px 22px;align-items:start}
@media(max-width:1200px){main{grid-template-columns:repeat(2,1fr)}}@media(max-width:620px){main{grid-template-columns:1fr}}
.col h2{font-size:12px;text-transform:uppercase;letter-spacing:.12em;color:var(--mute);margin:0 0 8px;display:flex;justify-content:space-between}
.card{background:var(--panel);border:1px solid var(--line);border-left:4px solid var(--accent);border-radius:10px;padding:11px 12px;margin-bottom:10px}
.card.late{border-left-color:var(--bad)}.card.needs_review{border-left-color:#c4a8ff}.card.ready{border-left-color:var(--ok)}.card.pending{border-left-color:#6b6253;opacity:.8;border-style:dashed}
.card.new{animation:in .7s ease-out,glow 2.5s ease-out}
@keyframes in{from{transform:translateY(-16px) scale(.97);opacity:0}}@keyframes glow{0%{box-shadow:0 0 0 2px var(--accent),0 0 24px var(--accent)}100%{box-shadow:none}}
.top{display:flex;justify-content:space-between;gap:8px;font-weight:600}.id{color:var(--accent)}
.meta{color:var(--mute);font-size:13px;margin:2px 0 6px}ul{list-style:none;margin:0;padding:0}li{padding:1px 0}li.started::after{content:" 🔥"}
.note{display:block;color:var(--warn);font-size:13px;font-weight:600}.badge{font-size:11px;padding:1px 7px;border-radius:99px;background:#2a251c;color:var(--mute);margin-left:6px}
.badge.red{background:#3a1d1a;color:var(--bad)}.badge.pay{color:var(--warn)}
.pay{margin-top:8px;padding-top:8px;border-top:1px dashed var(--line)}
.pay .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.pay img{width:84px;height:84px;object-fit:cover;border-radius:8px;border:1px solid var(--line);cursor:zoom-in}
.btn{border:0;border-radius:8px;padding:6px 12px;font:600 13px system-ui;cursor:pointer;color:#14110d}.btn.ok{background:var(--ok)}.btn.no{background:#3a1d1a;color:var(--bad)}.btn:disabled{opacity:.5}
.card.verify{border-color:#c4a8ff;border-left-color:#c4a8ff;animation:pulse 1.6s infinite}@keyframes pulse{50%{box-shadow:0 0 0 2px #c4a8ff55,0 0 22px #c4a8ff55}}
.badge.paid{background:#173a24;color:var(--ok)}.badge.proof{background:#2c2440;color:#c4a8ff}
.empty{color:#5f574a;font-size:13px;padding:8px 2px}
.feed{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:8px 10px;max-height:78vh;overflow:auto}
.feed div{font-size:12.5px;padding:5px 0;border-bottom:1px solid var(--line);color:var(--mute)}.feed div b{color:var(--ink);font-weight:500}.in{color:var(--ok)}.outb{color:var(--accent)}
#err{color:var(--bad);padding:0 22px}
</style></head><body>
<header><h1><b>RAHA</b> · Zaika Corner · Kitchen</h1>
<span class="stat">Open <b id="s-open">0</b></span><span class="stat">Orders today <b id="s-orders">0</b></span><span class="stat">Revenue <b id="s-rev">₹0</b></span>
<span class="live"><span class="dot"></span><span id="clock">connecting…</span> · <a href="#" id="snd" style="color:var(--accent)">🔔 sound off</a></span></header>
<div class="strip" id="strip"></div><div id="err"></div>
<main>
<section class="col"><h2>Taking order <span id="n-pending">0</span></h2><div id="c-pending"></div></section>
<section class="col"><h2>Queued <span id="n-queued">0</span></h2><div id="c-queued"></div></section>
<section class="col"><h2>Cooking <span id="n-cooking">0</span></h2><div id="c-cooking"></div></section>
<section class="col"><h2>Ready / needs decision <span id="n-ready">0</span></h2><div id="c-ready"></div></section>
<section class="col" id="manual-col" style="display:none"><h2>⚠ Manual orders (AI down) <span id="n-manual">0</span></h2><div id="c-manual"></div></section>
<section class="col"><h2>Live activity</h2><div class="feed" id="feed"></div></section>
</main>
<script>
const $=id=>document.getElementById(id);let seen=new Set(),first=true,sound=false,ctx;
const q=location.search;const tok=new URLSearchParams(q).get("token");const tq=tok?"?token="+encodeURIComponent(tok):"";
$("snd").onclick=e=>{e.preventDefault();sound=!sound;$("snd").textContent=sound?"🔔 sound on":"🔔 sound off";if(sound&&!ctx)ctx=new (window.AudioContext||window.webkitAudioContext)()};
function ping(){if(!sound||!ctx)return;const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=880;g.gain.value=.12;o.connect(g);g.connect(ctx.destination);o.start();g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.4);o.stop(ctx.currentTime+.4)}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function card(o,isNew){const cls=["card",o.late?"late":"",o.state==="needs_review"?"needs_review":"",o.state==="ready"?"ready":"",["draft","awaiting_confirm"].includes(o.state)?"pending":"",o.payment==="upi_pending"&&o.proof&&o.proof.status==="submitted"?"verify":"",isNew?"new":""].join(" ");
return '<div class="'+cls+'" data-id="'+o.id+'"><div class="top"><span><span class="id">#'+o.id+'</span> '+esc(o.customer)+' <span style="color:var(--mute);font-weight:400">'+esc(o.tail)+'</span></span><span>₹'+o.total+'</span></div>'
+'<div class="meta">'+(o.fulfilment==="delivery"?"🛵 ":"🥡 ")+esc(o.where||"")+' <span class="badge">'+esc(o.channel)+'</span><span class="badge pay">'+esc(o.payment.replace("_"," "))+'</span>'+(o.late?'<span class="badge red">LATE</span>':"")+(o.promised?'<span class="badge">by '+esc(o.promised)+'</span>':"")+(o.state==="needs_review"?'<span class="badge red">needs decision</span>':"")+'</div>'
+(o.code?'<div class="meta">🔑 handover code <b style="color:var(--fg,#fff);letter-spacing:2px">'+o.code+'</b></div>':'')+'<ul>'+o.lines.map(l=>'<li class="'+(l.started?"started":"")+'">'+l.qty+' × '+esc(l.name)+(l.note?'<span class="note">⚠ '+esc(l.note)+'</span>':"")+'</li>').join("")+'</ul>'+payBox(o)+'</div>'}
function payBox(o){if(o.payment==="paid")return '<div class="pay"><span class="badge paid">✔ paid</span></div>';if(o.payment!=="upi_pending")return "";
const pr=o.proof;let h='<div class="pay"><div class="meta">UPI ₹'+o.total+(o.qrSent?' · QR sent':' · QR not sent yet')+(pr?(pr.status==="rejected"?' · <span style="color:var(--bad)">last screenshot rejected</span>':' · <b style="color:#c4a8ff">screenshot received '+esc(pr.at)+'</b>'):' · waiting for screenshot')+'</div><div class="row">';
if(pr&&pr.status==="submitted")h+='<a href="/eve/v1/kitchen/proof/'+o.id+tq+'" target="_blank"><img alt="payment screenshot" src="/eve/v1/kitchen/proof/'+o.id+tq+'"></a>';
h+='<button class="btn ok" data-pay="approve" data-id="'+o.id+'">✔ Approve payment</button>';
if(pr&&pr.status==="submitted")h+='<button class="btn no" data-pay="reject" data-id="'+o.id+'">✖ Reject</button>';
return h+'</div></div>'}
document.addEventListener("click",async e=>{const mb=e.target.closest("button[data-manual]");if(mb){mb.disabled=true;try{await fetch("/eve/v1/kitchen/manual"+tq,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id:mb.dataset.manual})});tick()}catch(err){mb.disabled=false}return}
const b=e.target.closest("button[data-pay]");if(!b)return;b.disabled=true;
try{const r=await fetch("/eve/v1/kitchen/payment"+tq,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({orderId:b.dataset.id,action:b.dataset.pay})});if(!r.ok)throw new Error("HTTP "+r.status);tick()}catch(err){alert("Could not update payment: "+err.message);b.disabled=false}});
const last={};
/* only touch the DOM when a section really changed, so buttons are never replaced under the cursor */
function put(el,html){const k=el.id;const sig=html.replace(/ new"/g,'"');if(last[k]===sig)return;last[k]=sig;el.innerHTML=html}
function fill(id,list,newIds){put($("c-"+id),list.length?list.map(o=>card(o,newIds.has(o.id))).join(""):'<div class="empty">nothing here</div>');$("n-"+id).textContent=list.length}
async function tick(){try{const r=await fetch("/eve/v1/kitchen/dashboard.json"+(tok?"?token="+encodeURIComponent(tok):""),{cache:"no-store"});if(!r.ok)throw new Error("HTTP "+r.status);const d=await r.json();$("err").textContent="";
const keyOf=o=>o.id+":"+(["draft","awaiting_confirm"].includes(o.state)?"p":"c");const newIds=new Set();let fresh=false;
for(const o of d.orders){if(o.proof&&o.proof.status==="submitted"){const pk="proof:"+o.id+o.proof.stamp;if(!seen.has(pk)){seen.add(pk);if(!first){newIds.add(o.id);fresh=true}}}const k=keyOf(o);if(!seen.has(k)){seen.add(k);if(!first){newIds.add(o.id);fresh=true}}}first=false;if(fresh)ping();
const man=d.manual||[];$("manual-col").style.display=man.length?"":"none";$("n-manual").textContent=man.length;
put($("c-manual"),man.map(m=>'<div class="card needs_review"><div class="top"><span><span class="id">'+m.id+'</span> '+esc(m.name)+' <span style="color:var(--mute);font-weight:400">'+esc(m.who)+'</span></span><span>'+esc(m.at)+'</span></div><ul>'+m.texts.map(t=>'<li>'+esc(t)+'</li>').join("")+'</ul><button class="btn ok" data-manual="'+m.id+'">✔ Handled</button></div>').join(""));
const st=o=>o.state;fill("pending",d.orders.filter(o=>["draft","awaiting_confirm"].includes(st(o))),newIds);
fill("queued",d.orders.filter(o=>st(o)==="confirmed"),newIds);fill("cooking",d.orders.filter(o=>st(o)==="cooking"),newIds);
fill("ready",d.orders.filter(o=>["ready","needs_review"].includes(st(o))),newIds);
$("s-open").textContent=d.stats.open;$("s-orders").textContent=d.stats.orders;$("s-rev").textContent="₹"+d.stats.revenue;$("clock").textContent="live · "+d.at;
put($("strip"),(d.out.length?d.out.map(x=>'<span class="tag out">🚫 '+esc(x)+' — OUT</span>').join(""):'<span class="tag" style="color:var(--mute)">86 board: nothing out</span>')+d.low.map(x=>'<span class="tag low">📉 '+esc(x)+'</span>').join("")+(d.paymentsToVerify||[]).map(p=>'<span class="tag apr">💸 verify payment #'+p.id+' · ₹'+p.total+'</span>').join("")+d.approvals.map(a=>'<span class="tag apr">🙋 '+a.id+' · #'+a.orderId+' · '+esc(a.reason.replace("_"," "))+'</span>').join(""));
put($("feed"),d.feed.map(f=>'<div><span class="'+(f.dir==="in"?"in":"outb")+'">'+(f.dir==="in"?"▶ in":"◀ out")+'</span> '+f.at+' · <b>'+esc(f.who)+'</b> ['+f.channel+']<br>'+esc(f.text)+'</div>').join(""))}
catch(e){$("err").textContent="Dashboard offline: "+e.message}}
tick();setInterval(tick,2000);
</script></body></html>`;
