const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const api = require('../server/api.cjs');

const empId = '11111111-1111-4111-8111-111111111111';
const adminId = '22222222-2222-4222-8222-222222222222';

function loadRelocationsFn({ employeeExists = true } = {}) {
    let upserted = null;
    let deletedId = null;
    const db = {
        from(table) {
            const q = {
                select() { return q; },
                eq(col, val) {
                    if (table === 'employee_relocations' && col === 'id') deletedId = val;
                    return q;
                },
                upsert(payload) {
                    upserted = payload;
                    return q;
                },
                delete() { return q; },
                async maybeSingle() {
                    return { data: employeeExists ? { id: empId, base_office: 'Pedro Leopoldo' } : null };
                },
                async single() {
                    return { data: { id: '33333333-3333-4333-8333-333333333333', ...upserted } };
                }
            };
            return q;
        }
    };
    const exported = {};
    vm.runInThisContext('(function(require,exports){' + fs.readFileSync('netlify/functions/relocations.cjs', 'utf8') + '\n})')(
        name => name === '../../server/api.cjs'
            ? { ...api, authenticate: async (event, adminOnly) => { assert.equal(adminOnly, true); return { db, user: { id: adminId } }; } }
            : name === '../../server/validation.cjs'
                ? require('../server/validation.cjs')
                : require(name),
        exported
    );
    return {
        call: (method, payload) => exported.handler({ httpMethod: method, body: JSON.stringify(payload) }),
        getUpserted: () => upserted,
        getDeletedId: () => deletedId
    };
}

test('relocations function upserts and deletes employee relocations', async () => {
    const fn = loadRelocationsFn();
    const res = await fn.call('POST', {
        employee_id: empId,
        relocation_date: '2026-12-15',
        target_location: 'Belo Horizonte',
        reason: 'Atendimento em BH na terça'
    });
    assert.equal(res.statusCode, 200);
    assert.equal(fn.getUpserted().original_office, 'Pedro Leopoldo');
    assert.equal(fn.getUpserted().target_location, 'Belo Horizonte');
    assert.equal(fn.getUpserted().created_by, adminId);

    const delRes = await fn.call('DELETE', { id: '33333333-3333-4333-8333-333333333333' });
    assert.equal(delRes.statusCode, 200);
    assert.equal(fn.getDeletedId(), '33333333-3333-4333-8333-333333333333');

    const badMethod = await fn.call('GET', {});
    assert.equal(badMethod.statusCode, 405);
});

test('relocations function rejects unknown employee', async () => {
    const fn = loadRelocationsFn({ employeeExists: false });
    const res = await fn.call('POST', {
        employee_id: empId,
        relocation_date: '2026-12-15',
        target_location: 'Belo Horizonte'
    });
    assert.equal(res.statusCode, 404);
});

test('frontend computes effective location, relocations, and saves employee regime and benefits', async () => {
    const script = [...fs.readFileSync('index.html', 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
    const elements = new Map();
    const storage = new Map();
    const rows = [];
    const relocations = [];
    const el = id => {
        if (!elements.has(id)) {
            const classes = new Set();
            elements.set(id, {
                value: '', innerText: '', textContent: '', innerHTML: '', options: [], children: [],
                classList: { add: v => classes.add(v), remove: v => classes.delete(v), contains: v => classes.has(v), toggle: (v, a) => a ? classes.add(v) : classes.delete(v) },
                add(o) { this.options.push(o); },
                replaceChildren() { this.options = []; this.children = []; },
                setAttribute() {}, removeAttribute() {}, focus() {}, checkValidity() { return Boolean(this.value); }, reportValidity() {}
            });
        }
        return elements.get(id);
    };
    const portal = {
        identity: { admin: true },
        employeeByName: n => rows.find(e => e.full_name === n),
        async saveEmployee(values, id) {
            const record = { ...values, id: id || empId, active: true };
            rows.push(record);
            context.newRows = rows;
            vm.runInContext('replaceEmployees(newRows)', context);
            return record;
        },
        async saveRelocation(values) {
            const record = { ...values, id: '44444444-4444-4444-8444-444444444444' };
            relocations.push(record);
            context.newRelocs = relocations;
            vm.runInContext('replaceRelocations(newRelocs)', context);
            return record;
        }
    };
    const context = vm.createContext({
        document: { body: el('body'), getElementById: el, querySelector: () => el('submit'), querySelectorAll: () => [], addEventListener() {} },
        window: { Portal: portal, location: { pathname: '/' }, history: { pushState() {} }, scrollTo() {}, addEventListener() {} },
        crypto: { randomUUID: () => require('node:crypto').randomUUID() },
        localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
        Option: function (text, value) { this.text = text; this.value = value; },
        console, alert: () => {}, setTimeout
    });
    vm.runInContext(script, context);
    vm.runInContext('showToast=()=>{};renderAdminTable=()=>{};', context);

    el('form-colaborador-nome').value = 'JOAO SILVA';
    el('form-colaborador-cpf').value = '123.456.789-00';
    el('form-colaborador-email').value = 'joao@example.com';
    el('form-colaborador-cargo').value = 'CLT';
    el('form-colaborador-regime').value = 'hibrido';
    el('form-colaborador-office-days').value = '3';
    el('form-colaborador-home-days').value = '2';
    el('form-colaborador-city').value = 'Pedro Leopoldo';
    el('form-colaborador-office').value = 'Pedro Leopoldo';
    el('form-colaborador-vr').value = '850.00';
    el('form-colaborador-vt').value = '240.00';
    el('form-colaborador-bolsa').value = '1200.50';
    await vm.runInContext('saveColaboradorSubmit()', context);

    assert.equal(rows[0].work_regime, 'hibrido');
    assert.equal(rows[0].office_days, 3);
    assert.equal(rows[0].home_days, 2);
    assert.equal(rows[0].home_city, 'Pedro Leopoldo');
    assert.equal(rows[0].base_office, 'Pedro Leopoldo');
    assert.equal(rows[0].vr_cents, 85000);
    assert.equal(rows[0].vt_cents, 24000);
    assert.equal(rows[0].bolsa_auxilio_cents, 120050);

    rows[0].office_weekdays = ['seg', 'ter', 'qua'];
    // 2026-12-15 is Tuesday (ter), 2026-12-17 is Thursday (qui)
    const tueNormal = vm.runInContext(`computeEffectiveLocation(employeeRecords[0], '2026-12-15', null)`, context);
    const thuNormal = vm.runInContext(`computeEffectiveLocation(employeeRecords[0], '2026-12-17', null)`, context);
    assert.equal(tueNormal.location, 'Pedro Leopoldo');
    assert.equal(tueNormal.relocated, false);
    assert.equal(thuNormal.location, 'Home Office');

    el('relocation-employee-id').value = empId;
    el('relocation-date').value = '2026-12-15';
    el('relocation-target').value = 'Belo Horizonte';
    el('relocation-reason').value = 'Foi para BH na terça';
    await vm.runInContext('saveRelocationSubmit()', context);

    assert.equal(relocations.length, 1);
    assert.equal(relocations[0].target_location, 'Belo Horizonte');
    const tueRelocated = vm.runInContext(`computeEffectiveLocation(employeeRecords[0], '2026-12-15', relocationRecords[0])`, context);
    assert.equal(tueRelocated.location, 'Belo Horizonte');
    assert.equal(tueRelocated.relocated, true);
    assert.equal(tueRelocated.from, 'Pedro Leopoldo');
});
