/* ================= COMPARATIVOS (botão 📊 no Relatório e em Lançamentos; tela S.tab="cmp") =================
   Compara os gastos de dois períodos quaisquer, de qualquer ano:
   - Semana: semanas ISO (segunda a domingo, 52 ou 53 por ano; a semana 49 de 2026 vai de 30/11 a 06/12). Mostra também dia a dia.
   - Mês: qualquer mês com qualquer mês.
   - Ano: qualquer ano com qualquer ano, com os totais mês a mês. Deixando o ano B em "nenhum", vira a consulta anual de um só ano.
   Totais (receitas e despesas) vêm da period_summary, como o Resumo do relatório e o Painel. Categorias e dias vêm dos lançamentos,
   com as mesmas regras do relatório (contas corrente, dinheiro, cartão e vale; sem transferências; realizados ou com data até hoje).
   Cartão: meses e anos seguem a escolha "pela fatura / pela compra"; semanas sempre pela data da compra. */
const CMP_C={};let CMPT=0,CMPR=null;
const CM_MES=["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"],CM_DIA=["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"];
/* datas "aaaa-mm-dd" em UTC, sem fuso */
const cmU=(y,m,d)=>new Date(Date.UTC(y,m,d)),cmS=d=>d.toISOString().slice(0,10);
const cmAdd=(s,n)=>{const [y,m,d]=s.split("-").map(Number);return cmS(cmU(y,m-1,d+n));};
const cmSd=s=>s.slice(8,10)+"/"+s.slice(5,7);
const cmW1=y=>{const dw=(cmU(y,0,4).getUTCDay()+6)%7;return cmS(cmU(y,0,4-dw));};          /* segunda da semana 1 (a que tem 4 de janeiro) */
const cmWStart=(y,w)=>cmAdd(cmW1(y),7*(w-1));
const cmWN=y=>Math.round((Date.parse(cmW1(y+1))-Date.parse(cmW1(y)))/6048e5);              /* 52 ou 53 */
const cmWOf=s=>{const [y,m,d]=s.split("-").map(Number),dw=(cmU(y,m-1,d).getUTCDay()+6)%7,mon=cmAdd(s,-dw),yy=+cmAdd(mon,3).slice(0,4);
  return {y:yy,w:Math.round((Date.parse(mon)-Date.parse(cmW1(yy)))/6048e5)+1};};
const cmBr=v=>fmt(Number(v)||0,"BRL");
const cmSg=d=>(d>0.004?"+":d<-0.004?"−":"")+cmBr(Math.abs(d));
const cmPct=(a,b)=>b===0?(a===0?"":"novo"):((a-b)/Math.abs(b)*100>=0?"+":"−")+Math.abs((a-b)/Math.abs(b)*100).toFixed(1).replace(".",",")+"%";

function cmpInit(){const t=today();
  return {k:"w",wa:cmWOf(t),wb:cmWOf(cmAdd(t,-7)),ma:t.slice(0,7),mb:mAdd(t.slice(0,8)+"01",-1).slice(0,7),ya:+t.slice(0,4),yb:+t.slice(0,4)-1,met:"exp"};}

/* descritor -> período [f, t) */
function cmpPer(k,v){
  if(k==="w"){const f=cmWStart(v.y,v.w);return {k,f,t:cmAdd(f,7),short:"S"+v.w+"/"+v.y,lab:"Semana "+v.w+"/"+v.y+" ("+cmSd(f)+" a "+cmSd(cmAdd(f,6))+")"};}
  if(k==="m"){const f=v+"-01";return {k,f,t:mAdd(f,1),short:v.slice(5)+"/"+v.slice(0,4),lab:mlab(f)};}
  return {k,f:v+"-01-01",t:(v+1)+"-01-01",short:String(v),lab:String(v)};}

async function cmpLoad(P){
  const hid=S.hid,md=P.k==="w"?"buy":cm(),key=[hid,P.f,P.t,md].join("|");
  if(CMP_C[key])return CMP_C[key];
  const A=S.accounts,ids=A.map(a=>a.id),cards=A.filter(a=>a.type==="credit_card").map(a=>a.id),byStm=md==="stm"&&cards.length>0;
  if(!ids.length)throw new Error("Nenhuma conta ativa.");
  const sel="id,account_id,date,amount,fx_rate_to_base,status,category_id,transfer_group_id,statement_month";
  const txq=()=>{let q=sb.from("transactions").select(sel).eq("household_id",hid).in("account_id",ids).is("transfer_group_id",null);
    if(byStm){const L=cards.join(",");q=q.or(`and(account_id.not.in.(${L}),date.gte.${P.f},date.lt.${P.t}),and(account_id.in.(${L}),statement_month.gte.${P.f},statement_month.lt.${P.t})`);}
    else q=q.gte("date",P.f).lt("date",P.t);
    return q.order("date").order("id");};
  const jobs=[ddAll(txq),sb.rpc("period_summary",{p_household:hid,p_from:P.f,p_to:P.t,p_card_mode:md})];
  if(P.k==="y")for(let i=0;i<12;i++){const f=P.f.slice(0,5)+String(i+1).padStart(2,"0")+"-01";
    jobs.push(sb.rpc("period_summary",{p_household:hid,p_from:f,p_to:mAdd(f,1),p_card_mode:md}));}
  const R=await Promise.all(jobs),e=R.find(r=>r.error);
  if(e)throw new Error(e.error.message);
  const RT=new Set(["checking","cash","credit_card","benefit"]),TY={};A.forEach(a=>{TY[a.id]=a.type;});
  const td=today(),CAT={},DAY={};let chk=0;
  const top=id=>{let c=catById(id),k=0;while(c&&c.parent_id&&k<20){c=catById(c.parent_id);k++;}return c;};
  R[0].data.forEach(t=>{
    if(!RT.has(TY[t.account_id])||!(t.status==="posted"||t.date<=td))return;
    const v=Number(t.amount)*Number(t.fx_rate_to_base||1);if(!(v<0))return;        /* gastos = valores negativos (estornos ficam fora, como no Painel) */
    const tp=t.category_id?top(t.category_id):null,k=tp?tp.id:"",g=CAT[k]=CAT[k]||{name:tp?tp.name:"Sem categoria",tot:0,n:0};
    g.tot-=v;g.n++;chk-=v;DAY[t.date]=(DAY[t.date]||0)-v;});
  const sm=r=>{const x=(r.data&&r.data[0])||{};return {inc:Number(x.income)||0,exp:Math.abs(Number(x.expense)||0)};};
  const o=Object.assign({P,md,CAT,DAY,chk,MON:P.k==="y"?R.slice(2).map(sm):null},sm(R[1]));
  o.res=o.inc-o.exp;CMP_C[key]=o;return o;}

async function viewComp(){
  const C=S.cmp=S.cmp||cmpInit(),tok=++CMPT,hid=S.hid,cur=+today().slice(0,4);
  const yOpts=(sel,none)=>(none?`<option value="0" ${!sel?"selected":""}>— nenhum (só consulta anual) —</option>`:"")+
    Array.from({length:cur+2-(cur-12)},(_,i)=>cur+1-i).map(y=>`<option value="${y}" ${y===sel?"selected":""}>${y}</option>`).join("");
  const wBox=(s,v)=>`<div style="flex:1;min-width:150px"><b>${s==="wa"?"A":"B"}</b><label>Ano<select data-f="${s}.y">${yOpts(v.y)}</select></label>
    <label>Semana<select data-f="${s}.w">${Array.from({length:cmWN(v.y)},(_,i)=>i+1).map(w=>{const f=cmWStart(v.y,w);return `<option value="${w}" ${w===v.w?"selected":""}>${w} · ${cmSd(f)} a ${cmSd(cmAdd(f,6))}</option>`;}).join("")}</select></label></div>`;
  const mBox=(s,v)=>`<div style="flex:1;min-width:150px"><b>${s==="ma"?"A":"B"}</b><label>Mês<input type="month" data-f="${s}" value="${v}" min="2000-01" max="2100-12"></label></div>`;
  const yBox=(s,v,none)=>`<div style="flex:1;min-width:150px"><b>${s==="ya"?"A":"B"}</b><label>Ano<select data-f="${s}">${yOpts(v,none)}</select></label></div>`;
  const ctl=C.k==="w"?wBox("wa",C.wa)+wBox("wb",C.wb):C.k==="m"?mBox("ma",C.ma)+mBox("mb",C.mb):yBox("ya",C.ya,false)+yBox("yb",C.yb,true);
  $("main").innerHTML=`<div class="card"><button class="lk noprint" id="cpbk">← Relatório</button> <b style="font-size:1.3rem">📊 Comparativos</b>
    <div class="seg" style="margin-top:8px"><button data-k="w" class="${C.k==="w"?"on":""}">Semana</button><button data-k="m" class="${C.k==="m"?"on":""}">Mês</button><button data-k="y" class="${C.k==="y"?"on":""}">Ano</button></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap">${ctl}</div>
    <div class="mu">A é o período principal; B é o período comparado. A diferença é A − B (gastos maiores em A aparecem em vermelho).${C.k==="w"?" Semanas de segunda a domingo, numeradas pela regra ISO (52 ou 53 por ano); cartão pela data da compra.":""}</div></div>
    <div id="cpr" class="card mu">Carregando…</div>`;
  $("cpbk").onclick=()=>go("rel");
  document.querySelectorAll("[data-k]").forEach(b=>b.onclick=()=>{C.k=b.dataset.k;viewComp();});
  document.querySelectorAll("[data-f]").forEach(el=>el.onchange=()=>{const p=el.dataset.f.split("."),v=el.value;
    if(p.length===2){C[p[0]][p[1]]=Number(v);const o=C[p[0]];o.w=Math.min(o.w,cmWN(o.y));}
    else if(el.type==="month"){if(!v)return;C[p[0]]=v;}else C[p[0]]=Number(v);
    viewComp();});
  const dA=C.k==="w"?C.wa:C.k==="m"?C.ma:C.ya,dB=C.k==="w"?C.wb:C.k==="m"?C.mb:(C.yb||null);
  try{
    const [RA,RB]=await Promise.all([cmpLoad(cmpPer(C.k,dA)),dB?cmpLoad(cmpPer(C.k,dB)):null]);
    if(tok!==CMPT||S.hid!==hid||S.tab!=="cmp"||!$("cpr"))return;
    CMPR={RA,RB};cmpDraw();
  }catch(e){if(tok===CMPT&&$("cpr")){$("cpr").className="card neg";$("cpr").textContent=e.message;}}}

function cmpDraw(){
  const {RA,RB}=CMPR,C=S.cmp,B=!!RB,la=RA.P.short,lb=B?RB.P.short:"";
  const bars=(a,b,mx)=>mx>0?`<div style="height:5px;border-radius:3px;margin-top:4px;background:var(--ac);width:${Math.max(a/mx*100,a>0?1:0)}%"></div>${B?`<div style="height:5px;border-radius:3px;margin-top:2px;background:var(--mu,#9ca3af);width:${Math.max(b/mx*100,b>0?1:0)}%"></div>`:""}`:"";
  /* kind: "exp" (mais é pior), "inc"/"res" (mais é melhor) */
  const row=(name,a,b,kind,mx,sub)=>{const d=a-b,good=kind==="exp"?d<0:d>0,cls=!B||Math.abs(d)<0.005?"":good?"pos":"neg";
    return `<div class="row" style="display:block"><div style="display:flex;justify-content:space-between;gap:8px"><span>${name}</span>${B?`<span class="${cls}" style="text-align:right;white-space:nowrap"><b>${cmSg(d)}</b> <span class="mu">${cmPct(a,b)}</span></span>`:`<b>${cmBr(a)}</b>`}</div>
      <div class="mu">${la}: ${cmBr(a)}${B?" · "+lb+": "+cmBr(b):""}${sub||""}</div>${bars(Math.abs(a),Math.abs(b),mx)}</div>`;};
  const head=B?`${esc(RA.P.lab)} <span class="mu">×</span> ${esc(RB.P.lab)}`:esc(RA.P.lab);
  const mxe=Math.max(RA.exp,B?RB.exp:0);
  let h=`<b style="font-size:1.15rem">${head}</b><div class="mu">Cartão ${RA.md==="stm"?"pela fatura":"pela compra"}. Barra grande: ${la}${B?"; barra cinza: "+lb:""}.</div>
    <b style="display:block;margin-top:12px;border-bottom:2px solid var(--ac)">Resumo</b>
    ${row("Despesas",RA.exp,B?RB.exp:0,"exp",mxe)}${row("Receitas",RA.inc,B?RB.inc:0,"inc",Math.max(RA.inc,B?RB.inc:0))}${row("<b>Resultado</b>",RA.res,B?RB.res:0,"res",Math.max(Math.abs(RA.res),B?Math.abs(RB.res):0))}`;
  if(C.k==="w"){const fa=RA.P.f,fb=B?RB.P.f:"",D=i=>[RA.DAY[cmAdd(fa,i)]||0,B?(RB.DAY[cmAdd(fb,i)]||0):0],mx=Math.max(...[0,1,2,3,4,5,6].flatMap(D));
    h+=`<b style="display:block;margin-top:14px;border-bottom:2px solid var(--ac)">Despesas dia a dia (segunda a domingo)</b>`+
      [0,1,2,3,4,5,6].map(i=>{const [a,b]=D(i);return row(`${CM_DIA[i]} <span class="mu">${cmSd(cmAdd(fa,i))}${B?" × "+cmSd(cmAdd(fb,i)):""}</span>`,a,b,"exp",mx);}).join("");}
  if(C.k==="y"){const M=C.met,vv=(R,i)=>M==="res"?R.MON[i].inc-R.MON[i].exp:R.MON[i][M];
    const mx=Math.max(...Array.from({length:12},(_,i)=>Math.max(Math.abs(vv(RA,i)),B?Math.abs(vv(RB,i)):0)));
    h+=`<b style="display:block;margin-top:14px;border-bottom:2px solid var(--ac)">Mês a mês</b>
      <div class="seg" style="margin-top:6px"><button data-met="exp" class="${M==="exp"?"on":""}">Despesas</button><button data-met="inc" class="${M==="inc"?"on":""}">Receitas</button><button data-met="res" class="${M==="res"?"on":""}">Resultado</button></div>`+
      Array.from({length:12},(_,i)=>row(CM_MES[i],vv(RA,i),B?vv(RB,i):0,M==="exp"?"exp":M==="inc"?"inc":"res",mx)).join("")+
      `<div class="row" style="border-top:2px solid var(--ac)"><b>Total do ano</b><b>${cmBr(M==="exp"?RA.exp:M==="inc"?RA.inc:RA.res)}${B?" · "+cmBr(M==="exp"?RB.exp:M==="inc"?RB.inc:RB.res):""}</b></div>`;}
  /* despesas por categoria-mãe */
  const keys=[...new Set([...Object.keys(RA.CAT),...(B?Object.keys(RB.CAT):[])])],g=(R,k)=>R&&R.CAT[k]?R.CAT[k].tot:0,
    L=keys.map(k=>({k,n:(RA.CAT[k]||(B&&RB.CAT[k])).name,a:g(RA,k),b:g(RB,k),na:RA.CAT[k]?RA.CAT[k].n:0,nb:B&&RB.CAT[k]?RB.CAT[k].n:0})).sort((p,q)=>Math.max(q.a,q.b)-Math.max(p.a,p.b)),
    mxc=L.reduce((t,x)=>Math.max(t,x.a,x.b),0);
  h+=`<b style="display:block;margin-top:14px;border-bottom:2px solid var(--ac)">Despesas por categoria</b>`+
    (L.map(x=>row(esc(x.n),x.a,x.b,"exp",mxc,` · ${x.na}${B?" / "+x.nb:""} lanç.`)).join("")||'<p class="mu">Nenhuma despesa nos períodos.</p>');
  [RA,RB].filter(Boolean).forEach(R=>{if(Math.abs(R.chk-R.exp)>=0.01)h+=`<div class="mu neg">${R.P.short}: as categorias somam ${cmBr(R.chk)} e o Resumo mostra ${cmBr(R.exp)}; me avise para eu conferir.</div>`;});
  $("cpr").className="card";$("cpr").innerHTML=h;
  document.querySelectorAll("[data-met]").forEach(b=>b.onclick=()=>{C.met=b.dataset.met;cmpDraw();});}
