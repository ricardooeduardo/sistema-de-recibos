import './workspace.css';

const $ = id => document.getElementById(id);
const paths = {
    grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    receipt:'M5 21V3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2zM9 9h6M9 13h4',
    upload:'M12 15V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5',
    history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2',
    users:'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M16 3a4 4 0 010 8M22 21v-2a4 4 0 00-3-3.87M13 7a4 4 0 11-8 0 4 4 0 018 0',
    data:'M4 3h16v18H4zM4 9h16M4 15h16M10 9v12',
    logout:'M9 5H4v14h5M9 12h12M17 8l4 4-4 4',
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
    menu:'M3 6h18M3 12h18M3 18h18', plus:'M5 12h14M12 5v14',
    pin:'M19 10q0 5-7 12-7-7-7-12a7 7 0 1 1 14 0M15 10a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
    check:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12l3 3 5-6',
    clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
    draft:'M20 13v7H4V4h8m-3 11 1-4L19 2l3 3-9 9z',
    right:'M9 5l7 7-7 7', left:'M15 5l-7 7 7 7',
    send:'M3 10 21 3l-7 18-3-8zM11 13 21 3',
};
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
const titles = {home:'Visão geral', admin:'Colaboradores', benefits:'Novo recibo', participation:'Novo recibo', documents:'Documentos externos', data:'Dados e lançamentos', receipts:'Histórico de documentos'};
const zone = 'America/Sao_Paulo';
const brDay = date => new Date(date).toLocaleDateString('sv-SE',{timeZone:zone});
const pad = n => String(n).padStart(2,'0');
const months = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

export function createWorkspace({db, getEmployees, getIdentity, openHistory, openReceipt}) {
    let version=0;
    document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)));
    function menu(open) {
        $('navbar').classList.toggle('expanded',open);
        $('menu-toggle').setAttribute('aria-expanded',String(open));
    }
    $('menu-toggle').onclick=()=>menu(!$('navbar').classList.contains('expanded'));
    document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false);});
    document.addEventListener('click',e=>{if(!$('navbar').contains(e.target))menu(false);});
    $('team-search').onsubmit=e=>{
        e.preventDefault();
        $('admin-search-input').value=e.currentTarget.querySelector('input').value.trim();
        window.showView('admin');
        window.setAdminTab('team');
        $('admin-search-input').focus();
        e.currentTarget.reset();
    };
    function update(view) {
        const v=++version;
        menu(false);
        $('view-home').replaceChildren();
        const user=getIdentity();
        if(!user || !titles[view]) {
            $('team-search').reset();
            $('portal-account-name').textContent='';
            return;
        }
        const name=user.employee?.full_name || 'Administração';
        $('portal-account-name').textContent=name;
        $('account-avatar').textContent=name.split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase();
        $('account-role').textContent=user.admin?'Administrador':'Colaborador';
        $('account-role').classList.toggle('hidden',!user.employee);
        $('history-link').textContent=user.admin?'Histórico':'Meus documentos';
        $('workspace-title').textContent=user.admin?titles[view]:'Meus documentos';
        $('workspace-day').textContent=new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:zone});
        if(view==='home' && user.admin) dashboard(v);
    }
    async function dashboard(v) {
        const root=$('view-home');
        root.innerHTML='<p class="portal-empty" role="status">Carregando documentos…</p>';
        const rows=[];
        try {
            for(let offset=0;;offset+=200) {
                const {data,error}=await db.from('receipts').select('id,employee_name,kind,document_title,status,sent_at,created_at,signed_at,period,amount_cents,employee_id')
                    .neq('status','deleted').order('created_at',{ascending:false}).order('id').range(offset,offset+199);
                if(v!==version)return;
                if(error)throw error;
                rows.push(...data);
                if(data.length<200)break;
            }
        } catch {
            if(v===version)root.innerHTML='<p class="portal-message error">Não foi possível carregar os documentos. <button onclick="showView(\'home\')">Tentar novamente</button></p>';
            return;
        }
        const sent=rows.filter(r=>r.status==='sent').map(r=>({...r,day:brDay(r.sent_at||r.created_at)}));
        const signed=sent.filter(r=>r.signed_at).length;
        const metrics=[
            ['send','Enviados',sent.length,''],
            ['clock','Pendentes',sent.length-signed,'pending'],
            ['check','Assinados',signed,'signed'],
            ['draft','Rascunhos',rows.length-sent.length,'draft']
        ];
        root.innerHTML=`<div class="overview-actions"><h2>Documentos</h2><button class="portal-button primary" onclick="showView('create-receipt')">${icon('plus')}Novo recibo</button></div>
            <div class="metrics">${metrics.map(([key,label,n])=>`<button class="panel metric"><span class="tile">${icon(key)}</span><span>${label}<strong>${n}</strong></span>${icon('right')}</button>`).join('')}</div>
            <div class="overview-grid">
                <section class="panel activity"></section>
                <section class="panel mini-calendar"></section>
                <section class="panel latest"><div class="panel-head"><h2>Documentos recentes</h2><button class="text-link" id="all-history">Ver histórico ${icon('right')}</button></div><div id="recent-list"></div></section>
                <section class="panel team-summary"></section>
            </div>`;
        root.querySelectorAll('.metric').forEach((el,i)=>el.onclick=()=>openHistory(metrics[i][3]));
        $('all-history').onclick=()=>openHistory('');
        let [year,month]=brDay(new Date()).split('-').map(Number);
        function draw() {
            const annual=sent.filter(r=>r.day.startsWith(year+'-'));
            const counts=months.map((_,i)=>annual.filter(r=>Number(r.day.slice(5,7))===i+1));
            const max=Math.max(1,...counts.map(a=>a.length));
            const chart=root.querySelector('.activity');
            chart.innerHTML=`<div class="panel-head"><h2>Envios por mês</h2><span>${year}</span></div>
                <div class="legend"><span>Assinados</span><span>Pendentes</span></div>
                <div class="bars">${counts.map((list,i)=>{
                    const done=list.filter(r=>r.signed_at).length;
                    return `<button aria-label="${months[i]}, ${done} assinados, ${list.length-done} pendentes" aria-pressed="${i===month-1}"><span><b>${list.length}</b><i style="height:${(list.length-done)*100/max}%"></i><i style="height:${done*100/max}%"></i></span>${months[i].slice(0,3)}</button>`;
                }).join('')}</div>`;
            chart.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{month=i+1;draw();});
            const cal=root.querySelector('.mini-calendar');
            const first=new Date(year,month-1,1).getDay(),last=new Date(year,month,0).getDate();
            cal.innerHTML=`<div class="panel-head"><h2>${months[month-1]} de ${year}</h2><button aria-label="Mês anterior">${icon('left')}</button><button aria-label="Próximo mês">${icon('right')}</button></div>
                <div class="mini-days">${['D','S','T','Q','Q','S','S'].map(s=>`<span>${s}</span>`).join('')}${'<i></i>'.repeat(first)}
                ${Array.from({length:last},(_,i)=>{
                    const day=year+'-'+pad(month)+'-'+pad(i+1);
                    const n=counts[month-1].filter(r=>r.day===day).length;
                    return `<button data-day="${day}" ${n?'':'disabled'} aria-label="${i+1} de ${months[month-1]}, ${n} envios">${i+1}</button>`;
                }).join('')}</div><p>${counts[month-1].length?'Selecione um dia com envios.':'Nenhum envio neste mês.'}</p>`;
            cal.querySelectorAll('.panel-head button').forEach((b,i)=>b.onclick=()=>{
                const next=new Date(year,month-1+(i?1:-1),1);
                year=next.getFullYear();month=next.getMonth()+1;draw();
            });
            cal.querySelectorAll('[data-day]:enabled').forEach(b=>b.onclick=()=>openHistory('',b.dataset.day));
        }
        draw();
        if(!rows.length)$('recent-list').innerHTML='<p class="portal-empty">Os documentos criados aparecerão aqui.</p>';
        for(const r of rows.slice(0,5)) {
            const b=document.createElement('button');
            b.className='recent-row';
            b.innerHTML=`<span class="tile">${icon(r.kind==='external'?'upload':'receipt')}</span><span><strong></strong><small></small></span><time>${brDay(r.created_at).split('-').reverse().join('/')}</time><span class="receipt-status ${r.signed_at?'signed':''}">${r.status==='draft'?'Rascunho':r.signed_at?'Assinado':'Pendente'}</span>${icon('right')}`;
            b.querySelector('strong').textContent=r.employee_name;
            b.querySelector('small').textContent=r.kind==='external'?r.document_title:r.kind==='benefits'?'Benefícios':'Participação nos lucros';
            b.onclick=()=>openReceipt(r);
            $('recent-list').append(b);
        }
        const people=getEmployees().filter(p=>p.active);
        const groups=[['presencial','Presencial'],['hibrido','Híbrido'],['remoto','Remoto'],[null,'Não definido']];
        const colors=['#0b3039','#a6bf4b','#59978c','#e0e8e6'];
        let start=0;
        const parts=groups.map(([key,label],i)=>{
            const count=people.filter(p=>(p.work_regime||null)===key).length;
            const from=start;start+=count*100/(people.length||1);
            return {count,label,color:colors[i],slice:`${colors[i]} ${from}% ${start}%`};
        });
        const team=root.querySelector('.team-summary');
        team.innerHTML=`<div class="panel-head"><h2>Regime de trabalho</h2><button aria-label="Ver colaboradores" onclick="showView('admin')">${icon('right')}</button></div>
            <div class="team-breakdown"><div class="donut" style="background:${people.length?'conic-gradient('+parts.map(p=>p.slice).join(',')+')':'#e0e8e6'}"><div><strong>${people.length}</strong>Ativos</div></div>
            <div>${parts.map(p=>`<p><i style="background:${p.color}"></i>${p.label}<b>${p.count}</b></p>`).join('')}</div></div>`;
    }
    return {update};
}
