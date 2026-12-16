const {test}=require('node:test');
const assert=require('node:assert/strict');
const {calendarInput,builtinCalendar,calculateBenefits,settingsInput}=require('../server/benefit-calculation.cjs');
const employee={work_regime:'hibrido',base_office:'Pedro Leopoldo',benefit_settings:{
    city:'Pedro Leopoldo',state:'MG',work_weekdays:['seg','ter','qua','qui','sex'],office_weekdays:['ter','qui'],
    rules:[{name:'VR',basis:'work',amount_cents:3050},{name:'VT',basis:'office',amount_cents:1000},{name:'Bolsa',basis:'monthly',amount_cents:100000}]
}};
const calendar=builtinCalendar(' Pedro   LEOPOLDO ','MG',2026);
test('municipal holiday follows the usual office even when relocated',()=>{
    const change={relocation_date:'2026-01-27',target_location:'Belo Horizonte'};
    const pl=calculateBenefits(employee,'2026-01',calendar,[change]);
    assert.equal(pl.totals.work,20);
    assert.equal(pl.days.find(d=>d.date===change.relocation_date).holiday,'Aniversário de Pedro Leopoldo');
    const bh=calculateBenefits({...employee,benefit_settings:{...employee.benefit_settings,city:'Belo Horizonte'}},'2026-01',builtinCalendar('Belo Horizonte','MG',2026));
    assert.equal(bh.totals.work,21);
    assert.equal(bh.total_cents-pl.total_cents,4050);
});
test('daily VR and VT discount only applicable holidays, scholarship stays fixed',()=>{
    const result=calculateBenefits(employee,'2026-12',calendar);
    assert.deepEqual(result.totals,{work:21,office:9,home:12});
    assert.deepEqual(result.lines.map(l=>l.deduction_cents),[6100,1000,0]);
    assert.equal(result.total_cents,173050);
    const nov=calculateBenefits(employee,'2026-11',calendar);
    assert.equal(nov.planned.work-nov.totals.work,2);
});
test('custom rules and relocations count only scheduled days',()=>{
    const updated={...employee,benefit_settings:{...employee.benefit_settings,rules:[{name:'Remoto',basis:'home',amount_cents:100}]}};
    const result=calculateBenefits(updated,'2026-12',calendar,[{relocation_date:'2026-12-01',target_location:'Home Office'},{relocation_date:'2026-12-05',target_location:'Belo Horizonte'}]);
    assert.equal(result.total_cents,1300);
    for(const regime of ['remoto','presencial']){
        const r=calculateBenefits({...employee,work_regime:regime},'2026-12',calendar);
        assert.equal(r.totals.office,regime==='remoto'?0:21);
    }
});
test('reject inconsistent schedules, invalid dates, missing or stale calendars',()=>{
    const input={date:'2026-01-01',name:'Ano Novo'};
    for(const holidays of [[input,input],[{...input,date:'2026-02-30'}],[{...input,date:'2027-01-01'}]]){
        assert.throws(()=>calendarInput({...calendar,holidays}));
    }
    assert.throws(()=>settingsInput({...employee.benefit_settings,office_weekdays:['dom']},employee));
    assert.throws(()=>calculateBenefits(employee,'2027-01',calendar));
    assert.throws(()=>calculateBenefits(employee,'2026-01',null));
    assert.throws(()=>calculateBenefits({...employee,benefit_settings:{...employee.benefit_settings,needs_review:true}},'2026-12',calendar));
});