/* ================= PREVISTOS COM DATA VENCIDA =================
   Lista os lançamentos status "planned" com data até hoje e permite marcá-los como "posted" (realizado).
   - Cartões entram (parcelas futuras não: só data até hoje).
   - Transferência: o botão age nas duas pernas (mesmo transfer_group_id).
   - Só muda o status. Valor e data não são alterados aqui.
   - Mês fechado: o banco recusa (check_period_lock); o app mostra a mensagem do banco. Reabra o fechamento e tente de novo. */

/* promove um conjunto de linhas; devolve {n: quantas mudaram, err: mensagem do banco ou undefined} */
async function pendPromote(rows){
  const hoje=today(),ids=[],gids=new Set();
  rows.forEach(t=>{if(t.transfer_group_id)gids.add(t.transfer_group_id);else ids.push(t.id);});
  let n=0;
  for(let i=0;i<ids.length;i+=100){
    const {data,error}=await sb.from("transactions").update({status:"posted"}).in("id",ids.slice(i,i+100)).eq("status","planned").select("id");
    if(error)return {n,err:error.message};
    n+=(data||[]).length;}
  const G=[...gids];
  for(let i=0;i<G.length;i+=100){
    const {data,error}=await sb.from("transactions").update({status:"posted"}).in("transfer_group_id",G.slice(i,i+100)).eq("status","planned").lte("date",hoje).select("id");
    if(error)return {n,err:error.message};
    n+=(data||[]).length;}
  return {n};
}

async function viewPend(msg,bad){
  const hoje=today();
  let q=sb.from("transactions").select("id,account_id,date,amount,description,transfer_group_id,installment_number,installment_total,categories(name),accounts!inner(name,type,currency)")
    .eq("household_id",S.hid).eq("status","planned").lte("date",hoje).order("date").limit(1000);
  if(S.pendAcc)q=q.eq("account_id",S.pendAcc);
  const {data,error}=await q;
  if(S.tab!=="pend")return;
  const back=()=>{S.pendAcc=null;const f=S.pendFrom||"acc";S.pendFrom=null;go(f);};
  if(error){$("main").innerHTML=`<div class="card"><button class="lk" id="bk">← Voltar</button><p class="neg">${esc(error.message)}</p></div>`;$("bk").onclick=back;return;}
  const L=data||[],R={},G={};
  L.forEach(t=>{R[t.id]=t;(G[t.account_id]=G[t.account_id]||{id:t.account_id,a:t.accounts,L:[]}).L.push(t);});
  const gs=Object.values(G).sort((x,y)=>x.a.name.localeCompare(y.a.name,"pt-BR"));
  const tot=rows=>Math.round(rows.reduce((r,t)=>r+Number(t.amount),0)*100)/100;
  $("main").innerHTML=`<div class="card"><button class="lk" id="bk">← Voltar</button> <b>Previstos com data vencida</b>
   <p class="mu">Lançamentos marcados como previstos cuja data já chegou. O saldo de Contas e o Painel já os contam; o Fechamento mensal só soma os realizados. Marque como realizado o que de fato aconteceu. O que não aconteceu, corrija a data na edição do lançamento. Em transferências, a marcação vale para as duas contas.</p>
   ${S.pendAcc?'<button class="sec" id="pall">Ver todas as contas</button>':""}
   ${L.length?`<div class="row"><span>${L.length} lançamento(s) em ${gs.length} conta(s)${L.length>=1000?" (mostrando os 1000 mais antigos)":""}</span></div><button class="pri" id="pmk">Marcar todos como realizados</button>`:'<p class="pos">Nenhum previsto com data vencida ✓</p>'}
   <p id="pm" class="${bad?"neg":"pos"}">${esc(msg||"")}</p></div>`
  +gs.map(g=>{const cur=g.a.currency.trim();return `<div class="card"><b>${esc(g.a.name)}</b> <span class="mu">${g.L.length} lançamento(s) · soma ${fmt(tot(g.L),cur)}</span>
   <div><button class="x" data-pg="${g.id}">Marcar todos desta conta</button></div>
   ${g.L.map(t=>`<div class="row"><div><div>${esc(t.description||t.categories?.name||"Sem descrição")}${t.installment_total?` <span class="mu">${t.installment_number}/${t.installment_total}</span>`:""}</div>
    <div class="mu">${fdt(t.date)}${t.categories?.name?" · "+esc(t.categories.name):""}${t.transfer_group_id?" · transferência":""}</div></div>
    <div style="text-align:right;white-space:nowrap"><span class="${t.amount<0?"neg":"pos"}">${fmt(t.amount,cur)}</span> <button class="x" data-pr="${t.id}">✓ Realizado</button></div></div>`).join("")}</div>`;}).join("");
  $("bk").onclick=back;
  if($("pall"))$("pall").onclick=()=>{S.pendAcc=null;viewPend();};
  const done=(n,errs)=>viewPend(
    (n?`${n} lançamento(s) marcado(s) como realizado(s) ✓`:"Nenhum lançamento foi alterado.")+(errs.length?" Não foi possível alterar: "+errs.join(" | "):""),
    errs.length>0||!n);
  document.querySelectorAll("[data-pr]").forEach(b=>b.onclick=async()=>{
    b.disabled=true;
    const r=await pendPromote([R[b.dataset.pr]]);
    done(r.n,r.err?[r.err]:[]);});
  document.querySelectorAll("[data-pg]").forEach(b=>b.onclick=async()=>{
    const g=G[b.dataset.pg],cur=g.a.currency.trim();
    if(!confirm(`Marcar ${g.L.length} lançamento(s) de "${g.a.name}" como realizado(s)?\nSoma: ${fmt(tot(g.L),cur)}`))return;
    b.disabled=true;
    const r=await pendPromote(g.L);
    done(r.n,r.err?[g.a.name+": "+r.err]:[]);});
  if($("pmk"))$("pmk").onclick=async()=>{
    if(!confirm(`Marcar ${L.length} lançamento(s) de ${gs.length} conta(s) como realizado(s)?`))return;
    $("pmk").disabled=true;
    let n=0;const errs=[];
    for(const g of gs){const r=await pendPromote(g.L);n+=r.n;if(r.err)errs.push(g.a.name+": "+r.err);}
    done(n,errs);};
}
