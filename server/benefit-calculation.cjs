const {fail}=require('./validation.cjs');
const weekdays=['dom','seg','ter','qua','qui','sex','sab'];
const normalizeCity=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
function settingsInput(input,employee) {
    if(!input || typeof input!=='object') fail('Informe os dados de cálculo.');
    const city=String(input.city||'').trim().replace(/\s+/g,' '),state=String(input.state||'').toUpperCase();
    if(city.length<2 || city.length>120 || !/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(state)) fail('Informe a cidade e a UF do escritório habitual.');
    if(!['presencial','hibrido','remoto'].includes(employee.work_regime)) fail('Defina primeiro o regime de trabalho no cadastro do colaborador.');
    const days=(values)=>{if(!Array.isArray(values) || !values.length || values.some(d=>!weekdays.includes(d)) || new Set(values).size!==values.length) fail('Selecione os dias de trabalho sem repetições.');return values;};
    const work_weekdays=days(input.work_weekdays);
    const office_weekdays=employee.work_regime==='presencial'?work_weekdays:employee.work_regime==='remoto'?[]:input.office_weekdays;
    if(!Array.isArray(office_weekdays) || new Set(office_weekdays).size!==office_weekdays.length || office_weekdays.some(d=>!work_weekdays.includes(d))) fail('Dias presenciais devem fazer parte dos dias de trabalho.');
    if(employee.work_regime==='hibrido' && (!office_weekdays.length || office_weekdays.length===work_weekdays.length)) fail('No regime híbrido selecione dias presenciais e remotos.');
    if(!Array.isArray(input.rules) || !input.rules.length || input.rules.length>20) fail('Cadastre de 1 a 20 benefícios.');
    const rules=input.rules.map(r=>{
        if(!r || typeof r!=='object') fail('Benefício inválido.');
        const name=String(r.name||'').trim();
        if(!name || name.length>80 || !['work','office','home','monthly'].includes(r.basis) || !Number.isSafeInteger(r.amount_cents) || r.amount_cents<0 || r.amount_cents>99999999) fail('Confira nome, regra e valor dos benefícios.');
        return {name,basis:r.basis,amount_cents:r.amount_cents};
    });
    return {city,state,work_weekdays,office_weekdays,rules};
}
function calendarInput(input) {
    const city=String(input.city||'').trim(),state=String(input.state||'').toUpperCase(),year=Number(input.year);
    if(city.length<2 || city.length>120 || !/^[A-Z]{2}$/.test(state) || !Number.isInteger(year) || year<2020 || year>2100) fail('Confira cidade, UF e ano do calendário.');
    if(!Array.isArray(input.holidays) || input.holidays.length>100) fail('Calendário inválido.');
    const dates=new Set();
    const holidays=input.holidays.map(h=>{
        if(!h || !new RegExp(`^${year}-\\d{2}-\\d{2}$`).test(h.date||'') || Number.isNaN(Date.parse(h.date)) || new Date(h.date).toISOString().slice(0,10)!==h.date || !String(h.name||'').trim() || String(h.name).length>120) fail('Informe datas válidas e nomes para os feriados.');
        if(dates.has(h.date)) fail('Há datas duplicadas no calendário.');dates.add(h.date);
        return {date:h.date,name:String(h.name).trim()};
    });
    return {city:normalizeCity(city),state,year,holidays};
}
function builtinCalendar(city,state,year) {
    const key=normalizeCity(city);
    if(year!==2026 || state!=='MG' || !['belo horizonte','pedro leopoldo'].includes(key)) return null;
    const dates=[['01-01','Confraternização Universal'],['04-03','Sexta-feira Santa'],['04-21','Tiradentes'],['05-01','Dia do Trabalho'],['06-04','Corpus Christi'],['08-15','Assunção de Nossa Senhora'],['09-07','Independência'],['10-12','Nossa Senhora Aparecida'],['11-02','Finados'],['11-15','Proclamação da República'],['11-20','Consciência Negra'],['12-08','Imaculada Conceição'],['12-25','Natal']];
    if(key==='pedro leopoldo')dates.push(['01-27','Aniversário de Pedro Leopoldo']);
    return {city:key,state,year,holidays:dates.map(([date,name])=>({date:`${year}-${date}`,name})).sort((a,b)=>a.date.localeCompare(b.date)),source:key==='pedro leopoldo'?'https://sapl.pedroleopoldo.mg.leg.br/media/sapl/public/normajuridica/2026/6957/decreto_n_2.526_de_5_de_janeiro_2026.pdf':'https://sufis.pbh.gov.br/index.php?id=358&option=com_content&view=article'};
}
function calculateBenefits(employee,month,calendar,relocations=[]) {
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||'')) fail('Selecione o mês de referência.');
    if(!employee.benefit_settings) fail('Salve as regras e os valores diários deste colaborador em Dados.');
    if(employee.benefit_settings.needs_review) fail('Confira e salve a escala e a cidade em Dados antes de calcular.');
    const settings=settingsInput(employee.benefit_settings,employee);
    if(!calendar || calendar.year!==Number(month.slice(0,4)) || normalizeCity(calendar.city)!==normalizeCity(settings.city) || calendar.state!==settings.state) fail('Cadastre o calendário de feriados desta cidade e ano antes de calcular.');
    const holidays=new Map(calendar.holidays.map(h=>[h.date,h.name]));
    const changes=new Map(relocations.map(r=>[r.relocation_date,r]));
    const totals={work:0,office:0,home:0},planned={work:0,office:0,home:0};const days=[];
    const [year,m]=month.split('-').map(Number);
    for(let d=1;d<=new Date(Date.UTC(year,m,0)).getUTCDate();d++) {
        const date=`${month}-${String(d).padStart(2,'0')}`,weekday=weekdays[new Date(date+'T12:00:00Z').getUTCDay()];
        if(!settings.work_weekdays.includes(weekday)) continue;
        const change=changes.get(date);
        const office=change?!['home office','remoto','remoto / home office'].includes(normalizeCity(change.target_location)):settings.office_weekdays.includes(weekday);
        const mode=office?'office':'home';planned.work++;planned[mode]++;
        const holiday=holidays.get(date);
        if(!holiday){totals.work++;totals[mode]++;}
        days.push({date,mode,holiday:holiday||null,location:change?.target_location || (office?employee.base_office:'Home Office')});
    }
    const lines=settings.rules.map(rule=>{
        const fixed=rule.basis==='monthly',quantity=fixed?1:totals[rule.basis],before=fixed?1:planned[rule.basis];
        return {...rule,quantity,planned_quantity:before,excluded_days:before-quantity,gross_cents:before*rule.amount_cents,deduction_cents:(before-quantity)*rule.amount_cents,total_cents:quantity*rule.amount_cents};
    });
    return {employee_id:employee.id,employee_name:employee.full_name,month,city:settings.city,state:settings.state,days,planned,totals,lines,total_cents:lines.reduce((n,l)=>n+l.total_cents,0)};
}
module.exports={normalizeCity,settingsInput,calendarInput,builtinCalendar,calculateBenefits};
