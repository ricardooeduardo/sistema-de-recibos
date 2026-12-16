export function createBenefitData({apiJson,getEmployees,getIdentity,refreshEmployees}) {
    const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const money=v=>(v/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    const week=[['seg','Seg'],['ter','Ter'],['qua','Qua'],['qui','Qui'],['sex','Sex'],['sab','Sáb'],['dom','Dom']];
    let initialized=false,result=null,version=0,busy=false,calendarVersion=0,receiptVersion=0,dirty=false,calendarDirty=false;
    function changed(calendar=false){
        invalidate();
        if(calendar) calendarDirty=true;
        else dirty=true;
        $('data-calculate').disabled=true;
        message(calendarDirty?'Salve o calendário antes de calcular.':'Salve os dados para atualizar os lançamentos.');
    }
    const message=(text,error=false)=>{if($('data-message')){$('data-message').textContent=text;$('data-message').classList.toggle('error',error);}};
    const person=()=>getEmployees().find(e=>e.id===$('data-employee')?.value);
    function invalidate(){++version;result=null;if($('data-results'))$('data-results').replaceChildren();if($('data-use'))$('data-use').disabled=true;}
    function lock(value){busy=value; $('data-fields').disabled=value; $('data-save').disabled=value;$('data-calculate').disabled=value||dirty||calendarDirty;$('data-edit').disabled=value;$('data-employee').disabled=value;$('data-month').disabled=value;$('data-use').disabled=value||!result;}
    function ruleRow(rule={name:'',basis:'work',amount_cents:0}) {
        const row=document.createElement('div');row.className='data-rule';
        row.innerHTML=`<label>Benefício<input data-rule-name maxlength="80" value="${esc(rule.name)}" required></label><label>Valor (R$)<input data-rule-amount type="number" min="0" max="999999.99" step="0.01" value="${(rule.amount_cents/100).toFixed(2)}" required></label><label>Aplicar valor<select data-rule-basis><option value="work">Por dia trabalhado</option><option value="office">Por dia presencial</option><option value="home">Por dia remoto</option><option value="monthly">Mensal fixo</option></select></label><button type="button" class="portal-button">Remover</button>`;
        row.querySelector('select').value=rule.basis;
        row.querySelector('button').onclick=()=>{row.remove();changed();};
        $('data-rules').append(row);
    }
    function readSettings() {
        return {city:$('data-city').value.trim(),state:$('data-state').value.trim().toUpperCase(),work_weekdays:[...document.querySelectorAll('[name="data-work"]:checked')].map(e=>e.value),office_weekdays:[...document.querySelectorAll('[name="data-office"]:checked')].map(e=>e.value),rules:[...$('data-rules').children].map(row=>({name:row.querySelector('[data-rule-name]').value,basis:row.querySelector('[data-rule-basis]').value,amount_cents:Math.round(Number(row.querySelector('[data-rule-amount]').value)*100)}))};
    }
    function fillPerson() {
        invalidate();dirty=calendarDirty=false;lock(false);message('');const p=person();
        $('data-fields').classList.toggle('hidden',!p);
        $('data-profile').textContent=p?'':'Cadastre ou selecione um colaborador ativo para configurar os lançamentos.';
        $('data-fields').disabled=!p;$('data-save').disabled=!p;$('data-calculate').disabled=!p;$('data-edit').disabled=!p;
        if(!p){++calendarVersion;return;}
        const s=p.benefit_settings;
        $('data-profile').textContent=`${p.full_name} · ${({hibrido:'Híbrido',presencial:'Presencial',remoto:'Remoto'})[p.work_regime]||'Regime não definido'} · Mora em ${p.home_city||'cidade não informada'} · Escritório: ${p.base_office||'não informado'}`;
        $('data-city').value=s?.city || p.base_office || '';$('data-state').value=s?.state || 'MG';
        const work=(!s?.needs_review && s?.work_weekdays) || (p.work_regime==='presencial' && p.office_weekdays?.length ? p.office_weekdays : null) || ['seg','ter','qua','qui','sex'];
        const office=(!s?.needs_review && s?.office_weekdays) || (p.work_regime==='presencial'?work:p.office_weekdays||[]);
        document.querySelectorAll('[name="data-work"]').forEach(e=>{e.checked=work.includes(e.value);});
        document.querySelectorAll('[name="data-office"]').forEach(e=>{e.checked=office.includes(e.value);});
        $('data-rules').replaceChildren();
        (s?.rules || [{name:'Vale Refeição (VR)',basis:'work',amount_cents:0},{name:'Vale Transporte',basis:'office',amount_cents:0},{name:'Bolsa Auxílio',basis:'monthly',amount_cents:p.bolsa_auxilio_cents||0},...(p.other_benefits||[]).map(r=>({...r,basis:'monthly'}))]).forEach(ruleRow);
        if(!s)message(p.work_regime?'Confira os dias de trabalho e informe os valores por dia. Os valores mensais de VR e VT não foram convertidos automaticamente.':'Use Editar cadastro completo para definir o regime de trabalho.');
        const hybrid=p.work_regime==='hibrido';
        document.querySelector('[name="data-office"]').closest('.data-week').classList.toggle('hidden',!hybrid);
        if(s?.needs_review){
            changed();
            message('O cadastro mudou. Confira a escala e a cidade do escritório e salve os dados para recalcular.');
        }
        loadCalendar();
        if(s && !dirty)calculate();
    }
    async function loadCalendar() {
        const request=++calendarVersion;
        calendarDirty=false;
        $('data-calendar-source').replaceChildren();
        $('data-calendar-save').disabled=$('data-holidays').disabled=true;
        $('data-holidays').value='';$('data-calendar-note').textContent='Carregando calendário…';
        const city=$('data-city').value,state=$('data-state').value,year=Number($('data-month').value.slice(0,4));
        if(!city.trim() || !state || !year){$('data-calendar-note').textContent='Informe a cidade, a UF e o mês.';return;}
        try {
            const {calendar}=await apiJson('benefit-data',{action:'calendar',city,state,year});
            if(request!==calendarVersion || !getIdentity()?.admin)return;
            $('data-calendar-save').disabled=$('data-holidays').disabled=false;
            $('data-holidays').value=(calendar?.holidays||[]).map(h=>`${h.date} | ${h.name}`).join('\n');
            $('data-calendar-note').textContent=calendar?`Calendário de ${city}/${state} — ${year}. Pontos facultativos não são descontados automaticamente.`:'Calendário ainda não cadastrado. Informe os feriados nacionais, estaduais e municipais aplicáveis ao ano e salve antes de calcular.';
            $('data-calendar-source').replaceChildren();
            if(calendar?.source){const a=document.createElement('a');a.href=calendar.source;a.target='_blank';a.rel='noopener';a.textContent='Consultar fonte oficial';$('data-calendar-source').append(a);}
        } catch(e){if(request===calendarVersion)$('data-calendar-note').textContent=e.message;}
    }
    async function calculate() {
        if(busy || !person() || dirty || calendarDirty)return;
        invalidate();const v=version;lock(true);message('Calculando dias e benefícios…');
        try {
            const {calculation}=await apiJson('benefit-data',{action:'calculate',employee_id:person().id,month:$('data-month').value});
            if(v!==version||!getIdentity()?.admin)return;
            result=calculation;renderResult();message('Lançamentos calculados. Confira os valores e use-os no recibo.');
        }catch(e){if(v===version)message(e.message,true);}finally{if(v===version)lock(false);}
    }
    function renderResult() {
        const r=result;
        $('data-results').innerHTML=`<h2>Lançamentos de ${esc(r.month.split('-').reverse().join('/'))}</h2><p>${esc(r.city)}/${esc(r.state)} · ${r.planned.work} dias previstos − ${r.planned.work-r.totals.work} feriados = <strong>${r.totals.work} dias trabalhados</strong> (${r.totals.office} presenciais e ${r.totals.home} remotos).</p><div class="data-table-scroll"><table><thead><tr><th>Benefício</th><th>Valor unitário</th><th>Quantidade</th><th>Antes dos feriados</th><th>Desconto</th><th>Lançamento</th></tr></thead><tbody>${r.lines.map(l=>`<tr><td>${esc(l.name)}${l.basis==='monthly'?' (mensal fixo)':''}</td><td>${money(l.amount_cents)}</td><td>${l.quantity}${l.basis==='monthly'?' mês':' dias'}</td><td>${money(l.gross_cents)}</td><td>${money(l.deduction_cents)}</td><td><strong>${money(l.total_cents)}</strong></td></tr>`).join('')}</tbody></table></div><p class="data-total">Total: ${money(r.total_cents)}</p><details><summary>Conferir dias e feriados descontados</summary><ul>${r.days.map(d=>`<li>${d.date.split('-').reverse().join('/')} · ${d.mode==='office'?'Presencial':'Remoto'} · ${d.holiday?'Descontado: '+esc(d.holiday):'Dia considerado'}</li>`).join('')}</ul></details>`;
    }
    function fillRows(calculation){
        const result=calculation;
        $('beneficios-rows').replaceChildren();
        result.lines.filter(l=>l.total_cents>0).forEach(l=>{
            window.addRow('beneficios',false);const row=$('beneficios-rows').lastElementChild,select=row.querySelector('select');
            if(![...select.options].some(o=>o.value===l.name))select.add(new Option(l.name,l.name));select.value=l.name;
            row.querySelector('.valor-beneficio').value=(l.total_cents/100).toFixed(2);
            row.querySelector('input[type="text"]').value=l.basis==='monthly'?`Valor mensal fixo · ${result.month}`:`${l.quantity} dias × ${money(l.amount_cents)}; ${l.excluded_days} feriados descontados · ${result.city}/${result.state}`;
        });
        window.calcularTudo();
    }
    let receiptKey='';
    const keyFor=(p,month)=>JSON.stringify([p?.id,month,p?.benefit_settings]);
    function useReceipt() {
        if(!result||busy)return;
        $('busca-colaborador').value='';
        window.populateColaboradoresSelect();
        $('nome').value=result.employee_name;
        window.preencherCPF();
        $('competencia-recibo').value=result.month;
        ++receiptVersion;
        receiptKey=keyFor(person(),result.month);
        fillRows(result);
        window.showView('benefits');
        window.showToast('Lançamentos incluídos para conferência.');
    }
    async function syncReceipt(force=false){
        const p=getEmployees().find(e=>e.full_name===$('nome').value && e.active);
        const month=$('competencia-recibo').value;
        const key=keyFor(p,month);
        if(!force && receiptKey===key)return;
        const request=++receiptVersion;
        if(receiptKey || p?.benefit_settings || !p){
            $('beneficios-rows').replaceChildren();
            window.calcularTudo();
        }
        receiptKey='';
        if(!p || !month || $('interface-benefits').classList.contains('hidden'))return;
        if(!p.benefit_settings){receiptKey=key;return;}
        try{
            const {calculation}=await apiJson('benefit-data',{action:'calculate',employee_id:p.id,month});
            if(request!==receiptVersion || !getIdentity()?.admin || $('nome').value!==p.full_name || $('competencia-recibo').value!==month)return;
            receiptKey=key;
            fillRows(calculation);
        }catch(e){if(request===receiptVersion)window.showToast(e.message);}
    }
    function ready(){
        const p=getEmployees().find(e=>e.full_name===$('nome').value);
        return !p?.benefit_settings || receiptKey===keyFor(p,$('competencia-recibo').value);
    }
    async function load(employeeId) {
        if(!getIdentity()?.admin)return;
        if(!initialized){
            $('benefit-data-root').innerHTML=`<div class="data-panel"><div class="data-grid"><label>Colaborador<select id="data-employee"></select></label><label>Mês do lançamento<input id="data-month" type="month"></label><button id="data-edit" class="portal-button" type="button">Editar cadastro completo</button></div><p id="data-profile"></p></div><fieldset id="data-fields" class="data-panel"><h2>Escala e cidade do escritório habitual</h2><div class="data-grid"><label>Cidade do escritório<input id="data-city" maxlength="120"></label><label>UF<input id="data-state" maxlength="2"></label></div><p>Os feriados desta cidade serão aplicados em todos os dias, inclusive nos remotos e nas realocações.</p><div class="data-week"><strong>Dias de trabalho</strong>${week.map(([v,l])=>`<label><input type="checkbox" name="data-work" value="${v}">${l}</label>`).join('')}</div><div class="data-week"><strong>Dias presenciais (híbrido)</strong>${week.map(([v,l])=>`<label><input type="checkbox" name="data-office" value="${v}">${l}</label>`).join('')}</div><p>No regime presencial todos os dias de trabalho são presenciais; no remoto, nenhum. Ao salvar, a escala do cadastro será atualizada.</p><h2>Valores e regras dos benefícios</h2><div id="data-rules"></div><button id="data-add-rule" type="button" class="portal-button">Adicionar benefício</button><details class="data-calendar"><summary>Calendário de feriados da cidade e ano</summary><p id="data-calendar-note"></p><p id="data-calendar-source"></p><label>Uma data por linha: AAAA-MM-DD | Nome do feriado<textarea id="data-holidays" rows="10"></textarea></label><button id="data-calendar-save" type="button" class="portal-button">Salvar calendário da cidade</button><p>Este calendário é compartilhado por todos os colaboradores desta cidade. Informe o ano inteiro.</p></details></fieldset><div class="external-actions"><button id="data-save" class="portal-button primary">Salvar dados e calcular</button><button id="data-calculate" class="portal-button">Recalcular dados salvos</button><button id="data-use" class="portal-button" disabled>Usar lançamentos no recibo</button></div><p id="data-message" class="portal-message" role="status"></p><section id="data-results" class="data-panel" aria-live="polite"></section>`;
            $('data-month').value=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}).slice(0,7);
            $('data-employee').onchange=fillPerson;
            $('data-month').onchange=()=>{invalidate();loadCalendar();if(!dirty)calculate();};
            $('data-edit').onclick=()=>{if(person())window.openEditColaboradorModal(person().full_name);};
            $('data-fields').oninput=e=>changed(e.target.id==='data-holidays');
            $('data-city').onchange=loadCalendar;$('data-state').onchange=loadCalendar;
            $('data-add-rule').onclick=()=>{ruleRow();changed();};
            $('data-use').onclick=useReceipt;$('data-calculate').onclick=calculate;
            $('data-save').onclick=async()=>{
                if(busy||!person())return;
                if(calendarDirty)return message('Salve o calendário antes de calcular.',true);
                for(const field of $('data-fields').elements)if(!field.reportValidity())return;
                invalidate();const v=version;lock(true);
                try {await apiJson('benefit-data',{action:'save-settings',employee_id:person().id,settings:readSettings()});await refreshEmployees();if(v!==version)return;dirty=false;receiptKey='';lock(false);await calculate();}
                catch(e){if(v===version){message(e.message,true);lock(false);}}
            };
            $('data-calendar-save').onclick=async()=>{
                if(busy)return;invalidate();const v=version;lock(true);
                try {
                    const holidays=$('data-holidays').value.split('\n').filter(l=>l.trim()).map(line=>{const [date,...name]=line.split('|');return {date:date.trim(),name:name.join('|').trim()};});
                    await apiJson('benefit-data',{action:'save-calendar',city:$('data-city').value,state:$('data-state').value,year:Number($('data-month').value.slice(0,4)),holidays});
                    if(v===version){receiptKey='';loadCalendar();message('Calendário salvo. Recalcule os lançamentos.');}
                }catch(e){if(v===version)message(e.message,true);}finally{if(v===version)lock(false);}
            };
            initialized=true;
        }
        if(busy){
            if(employeeId && employeeId!==person()?.id){
                message('Aguarde o cálculo atual e selecione o colaborador desejado.');
            }
            return;
        }
        const selected=employeeId||$('data-employee').value;$('data-employee').replaceChildren(new Option('Selecione…',''));
        getEmployees().filter(p=>p.active).forEach(p=>$('data-employee').add(new Option(p.full_name,p.id)));
        $('data-employee').value=selected;
        if(!person() && $('data-employee').options.length>1)$('data-employee').selectedIndex=1;
        fillPerson();
    }
    function clear(){++version;++calendarVersion;++receiptVersion;receiptKey='';$('beneficios-rows').replaceChildren();result=null;initialized=false;busy=false;$('benefit-data-root')?.replaceChildren();}
    function invalidateSchedule() {
        ++receiptVersion;
        if(getEmployees().find(e=>e.full_name===$('nome').value)?.benefit_settings) receiptKey='';
        invalidate();
        if(initialized && busy)lock(false);
    }
    return {load,clear,syncReceipt,ready,invalidateSchedule};
}
