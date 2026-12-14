const { authenticate, json, wrap, body, check } = require('../../server/api.cjs');
const { relocationInput, uuid } = require('../../server/validation.cjs');

exports.handler = wrap(async event => {
    const { db, user } = await authenticate(event, true);
    const input = body(event);

    if (event.httpMethod === 'POST') {
        const values = relocationInput(input);
        const employee = check(await db.from('employees').select('id, base_office').eq('id', values.employee_id).eq('active', true).maybeSingle());
        if (!employee) throw Object.assign(new Error('Colaborador não encontrado.'), { status: 404 });
        const payload = {
            ...values,
            original_office: employee.base_office || null,
            created_by: user.id
        };
        const result = check(
            await db
                .from('employee_relocations')
                .upsert(payload, { onConflict: 'employee_id,relocation_date' })
                .select()
                .single()
        );
        return json(200, { relocation: result });
    }

    if (event.httpMethod === 'DELETE') {
        const id = uuid(input.id);
        check(await db.from('employee_relocations').delete().eq('id', id));
        return json(200, { ok: true });
    }

    return json(405, { error: 'Método não permitido.' });
});
