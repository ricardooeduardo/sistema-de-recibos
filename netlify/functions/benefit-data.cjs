const {authenticate,json,wrap,body,check}=require('../../server/api.cjs');
const {uuid,fail}=require('../../server/validation.cjs');
const {normalizeCity,settingsInput,calendarInput,builtinCalendar,calculateBenefits}=require('../../server/benefit-calculation.cjs');
exports.handler=wrap(async event=>{
    if(event.httpMethod!=='POST')return json(405,{error:'Método não permitido.'});
    const {db,user}=await authenticate(event,true),input=body(event);
    if(input.action==='save-calendar') {
        const values=calendarInput(input);
        if(!values.holidays.length)fail('Informe os feriados do ano antes de salvar.');
        return json(200,{calendar:check(await db.from('benefit_calendars').upsert({...values,updated_by:user.id,updated_at:new Date().toISOString()},{onConflict:'city,state,year'}).select().single())});
    }
    if(input.action==='calendar') {
        const {city,state,year}=calendarInput({...input,holidays:[]});
        const saved=check(await db.from('benefit_calendars').select('*').eq('city',city).eq('state',state).eq('year',year).maybeSingle());
        return json(200,{calendar:saved||builtinCalendar(city,state,year)});
    }
    const employee=check(await db.from('employees').select('*').eq('id',uuid(input.employee_id)).eq('active',true).maybeSingle());
    if(!employee)fail('Colaborador ativo não encontrado.');
    if(input.action==='save-settings') {
        const settings=settingsInput(input.settings,employee);
        return json(200,{employee:check(await db.from('employees').update({benefit_settings:settings,office_weekdays:settings.office_weekdays,office_days:settings.office_weekdays.length,home_days:settings.work_weekdays.length-settings.office_weekdays.length}).eq('id',employee.id).select().single())});
    }
    if(input.action!=='calculate')fail('Ação inválida.');
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month||''))fail('Mês inválido.');
    if(!employee.benefit_settings)fail('Salve primeiro as regras de cálculo em Dados.');
    const {city,state}=employee.benefit_settings,year=Number(input.month.slice(0,4));
    const calendar=check(await db.from('benefit_calendars').select('*').eq('city',normalizeCity(city)).eq('state',state).eq('year',year).maybeSingle())||builtinCalendar(city,state,year);
    const relocations=check(await db.from('employee_relocations').select('*').eq('employee_id',employee.id).gte('relocation_date',input.month+'-01').lte('relocation_date',input.month+'-'+new Date(Date.UTC(year,Number(input.month.slice(5)),0)).getUTCDate()));
    return json(200,{calculation:calculateBenefits(employee,input.month,calendar,relocations)});
});
