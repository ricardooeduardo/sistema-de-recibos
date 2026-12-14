const fail = message => { const e = new Error(message); e.status = 400; throw e; };
const uuid = value => {
    if (typeof value !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)) fail('Identificador inválido.');
    return value;
};
const VALID_WEEKDAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];
const VALID_REGIMES = ['presencial', 'hibrido', 'remoto'];

function optionalText(value, maxLen, label) {
    const text = String(value ?? '').trim().replace(/\s+/g, ' ');
    if (!text) return null;
    if (text.length > maxLen) fail(`${label} deve ter no máximo ${maxLen} caracteres.`);
    return text;
}

function nonNegCents(value, label) {
    if (value === undefined || value === null || value === '') return 0;
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 0 || n > 99999999) fail(`Informe um valor válido para ${label}.`);
    return n;
}

function daysCount(value, label) {
    if (value === undefined || value === null || value === '') return 0;
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 0 || n > 7) fail(`${label} deve estar entre 0 e 7 dias.`);
    return n;
}

function validDate(value, label) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '') || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
        fail(`${label} inválida.`);
    }
    return value;
}

function employeeInput(body) {
    const full_name = String(body.full_name || '').trim().replace(/\s+/g, ' ').toUpperCase();
    const cpf = String(body.cpf || '').replace(/\D/g, '');
    const email = String(body.email || '').trim().toLowerCase();
    const job_title = String(body.job_title || '').trim();
    if (full_name.length < 2 || full_name.length > 120) fail('Informe um nome entre 2 e 120 caracteres.');
    if (!/^\d{11}$/.test(cpf)) fail('Informe um CPF com 11 dígitos.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) fail('Informe um e-mail válido.');
    if (!job_title || job_title.length > 80) fail('Informe um cargo de até 80 caracteres.');

    const rawRegime = String(body.work_regime ?? '').trim().toLowerCase();
    const work_regime = rawRegime || null;
    if (work_regime && !VALID_REGIMES.includes(work_regime)) fail('Regime de trabalho inválido.');

    const home_days = daysCount(body.home_days, 'Dias em casa');
    const office_days = daysCount(body.office_days, 'Dias no escritório');
    if (home_days + office_days > 7) fail('A soma de dias em casa e no escritório não pode ultrapassar 7 dias.');

    let office_weekdays = [];
    if (body.office_weekdays !== undefined && body.office_weekdays !== null) {
        if (!Array.isArray(body.office_weekdays)) fail('Dias presenciais inválidos.');
        const normalized = body.office_weekdays.map(d => String(d ?? '').trim().toLowerCase());
        if (normalized.some(d => !VALID_WEEKDAYS.includes(d))) fail('Dia da semana inválido.');
        office_weekdays = VALID_WEEKDAYS.filter(d => normalized.includes(d));
    }
    if (work_regime === 'remoto' && (office_days || office_weekdays.length)) fail('No regime remoto, os dias presenciais devem ser zero.');
    if (work_regime === 'presencial' && home_days) fail('No regime presencial, os dias em casa devem ser zero.');
    if (office_weekdays.length && office_weekdays.length !== office_days) fail('A quantidade de dias presenciais deve corresponder aos dias da semana selecionados.');

    const home_city = optionalText(body.home_city, 120, 'Cidade onde mora');
    const base_office = optionalText(body.base_office, 120, 'Escritório presencial');
    const vr_cents = nonNegCents(body.vr_cents, 'VR');
    const vt_cents = nonNegCents(body.vt_cents, 'VT');
    const bolsa_auxilio_cents = nonNegCents(body.bolsa_auxilio_cents, 'Bolsa Auxílio');

    let other_benefits = [];
    if (body.other_benefits !== undefined && body.other_benefits !== null) {
        if (!Array.isArray(body.other_benefits) || body.other_benefits.length > 20) fail('Lista de outros benefícios inválida.');
        other_benefits = body.other_benefits.map(item => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) fail('Item de benefício inválido.');
            const name = optionalText(item.name, 80, 'Nome do benefício');
            if (!name) fail('Informe o nome de cada benefício adicional.');
            const amount_cents = nonNegCents(item.amount_cents, name);
            return { name, amount_cents };
        });
    }

    return {
        full_name, cpf, email, job_title,
        work_regime, home_days, office_days, office_weekdays,
        home_city, base_office, vr_cents, vt_cents, bolsa_auxilio_cents, other_benefits
    };
}

function relocationInput(body) {
    const employee_id = uuid(body.employee_id);
    const relocation_date = validDate(body.relocation_date, 'Data de realocação');
    const original_office = optionalText(body.original_office, 120, 'Escritório habitual');
    const target_location = optionalText(body.target_location, 120, 'Novo local');
    if (!target_location) fail('Informe o novo local ou escritório de realocação.');
    const reason = optionalText(body.reason, 240, 'Motivo');
    return { employee_id, relocation_date, original_office, target_location, reason };
}

function receiptInput(body) {
    const id = uuid(body.id), employee_id = uuid(body.employee_id);
    if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(body.period || '')) fail('Competência inválida.');
    validDate(body.received_on, 'Data de recebimento');
    if (!['participation','benefits','external'].includes(body.kind)) fail('Tipo de recibo inválido.');
    const external = body.kind === 'external';
    if (!external && (!Number.isSafeInteger(body.amount_cents) || body.amount_cents <= 0 || body.amount_cents > 99999999999)) fail('Informe um valor positivo para o recibo.');
    const extra = external ? {category_id:uuid(body.category_id),document_title:String(body.document_title || '').trim()} : {};
    if (external && (!extra.document_title || extra.document_title.length > 180)) fail('Informe um título de até 180 caracteres.');
    if (typeof body.pdf !== 'string' || body.pdf.length > 4194304 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.pdf)) fail('PDF inválido ou maior que 3 MB.');
    const pdf = Buffer.from(body.pdf, 'base64');
    if (pdf.length > 3145728 || pdf.subarray(0,5).toString() !== '%PDF-') fail('Envie um arquivo PDF de até 3 MB.');
    return { id, employee_id, period:body.period, received_on:body.received_on, kind:body.kind, amount_cents:external ? null : body.amount_cents, ...extra, pdf };
}

module.exports = { fail, uuid, employeeInput, relocationInput, receiptInput };
