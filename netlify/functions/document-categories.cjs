const { authenticate, json, wrap, body, check } = require('../../server/api.cjs');
const { fail } = require('../../server/validation.cjs');
exports.handler = wrap(async event => {
    if(event.httpMethod !== 'POST') return json(405,{error:'Método não permitido.'});
    const {db} = await authenticate(event,true);
    const name = String(body(event).name || '').trim().replace(/\s+/g,' ');
    if(!name || name.length > 80) fail('Informe uma categoria de até 80 caracteres.');
    const result = await db.from('document_categories').insert({name}).select().single();
    if(result.error?.code === '23505') return json(409,{error:'Esta categoria já existe. Selecione-a na lista.'});
    return json(201,{category:check(result)});
});
