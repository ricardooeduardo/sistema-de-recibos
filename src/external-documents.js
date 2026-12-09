// Files stay in memory until explicitly registered; each upload has a stable retry ID.
export function createExternalDocuments({db,apiJson,getIdentity,getEmployees}) {
    const $=id=>document.getElementById(id);
    let categories=[], queue=[], busy=false, generation=0;
    const notice=(text,error=false)=>{ $('external-message').textContent=text; $('external-message').classList.toggle('error',error); };
    function categoryOptions(select,value) {
        select.replaceChildren(new Option('Selecione a categoria…',''));
        categories.forEach(c=>select.add(new Option(c.name,c.id)));
        select.value=value || '';
    }
    async function load() {
        if(!getIdentity()?.admin) return;
        const version=generation;
        try {
            const {data,error}=await db.from('document_categories').select('id,name').order('name');
            if(error) throw new Error('Não foi possível carregar as categorias. Confira a configuração dos documentos externos.');
            if(version!==generation) return;
            categories=data;
            categoryOptions($('external-category'),$('external-category').value || categories[0]?.id);
            render();
        } catch(e) { notice(e.message,true); }
    }
    function render() {
        const target=$('external-queue'); target.replaceChildren();
        $('external-send').disabled=busy || !queue.some(item=>item.state!=='sent');
        $('external-files').disabled=busy;
        $('external-category').disabled=busy;
        $('external-add-category').disabled=busy;
        $('external-new-category').disabled=busy;
        $('external-clear').disabled=busy || !queue.length;
        $('external-count').textContent=queue.length ? `${queue.filter(i=>i.state==='sent').length} de ${queue.length} documentos enviados` : 'Nenhum documento selecionado';
        for(const item of queue) {
            const card=document.createElement('article');card.className='external-document-card';
            const heading=document.createElement('h2');heading.textContent=item.file.name;card.append(heading);
            const preview=document.createElement('iframe');preview.src=item.url;preview.title=`Prévia de ${item.file.name}`;card.append(preview);
            const link=document.createElement('a');link.href=item.url;link.target='_blank';link.rel='noopener';link.textContent='Abrir prévia em outra aba';card.append(link);
            const fields=document.createElement('fieldset');fields.disabled=busy || item.state==='sent' || Boolean(item.payload);card.append(fields);
            const field=(caption,input)=>{const label=document.createElement('label');label.textContent=caption;input.className='input-light';label.append(input);fields.append(label);};
            const title=document.createElement('input');title.value=item.title;title.maxLength=180;title.required=true;title.oninput=()=>{item.title=title.value;};field('Título do documento',title);
            const person=document.createElement('select');person.required=true;person.add(new Option('Selecione o colaborador…',''));
            getEmployees().filter(e=>e.active).forEach(e=>person.add(new Option(e.full_name,e.id)));
            person.value=item.employee;person.onchange=()=>{item.employee=person.value;};field('Vincular ao colaborador',person);
            const category=document.createElement('select');category.required=true;categoryOptions(category,item.category);category.onchange=()=>{item.category=category.value;};field('Categoria deste documento',category);
            const status=document.createElement('p');status.className='external-item-status';status.setAttribute('role','status');status.textContent=item.error || ({ready:'Aguardando cadastro',sending:'Enviando…',sent:'Enviado para assinatura'}[item.state]);card.append(status);
            const remove=document.createElement('button');remove.type='button';remove.className='portal-button';remove.textContent=item.state==='sent'?'Ocultar da lista':'Remover da lista';remove.disabled=busy;remove.onclick=()=>{URL.revokeObjectURL(item.url);queue=queue.filter(i=>i!==item);render();};card.append(remove);
            target.append(card);
        }
    }
    function addFiles(files) {
        if(busy || !getIdentity()?.admin) return;
        const rejected=[];
        for(const file of files) {
            if(!/\.pdf$/i.test(file.name) || file.size>3145728 || !file.size) {rejected.push(file.name);continue;}
            if(queue.length>=50) {rejected.push(file.name);continue;}
            if(queue.some(i=>i.file.name===file.name && i.file.size===file.size && i.file.lastModified===file.lastModified)) continue;
            queue.push({id:crypto.randomUUID(),file,url:URL.createObjectURL(file),title:file.name.replace(/\.pdf$/i,'').slice(0,180),employee:'',category:$('external-category').value,state:'ready',payload:null,error:''});
        }
        notice(rejected.length?`Não incluídos: ${rejected.join(', ')}. Use PDFs de até 3 MB, no máximo 50 por lote.`:'Vincule cada arquivo ao colaborador e confira a categoria antes de cadastrar. ',Boolean(rejected.length));render();
    }
    async function send() {
        if(busy || !getIdentity()?.admin) return;
        const pending=queue.filter(i=>i.state!=='sent');
        if(!pending.length) return;
        if(pending.some(i=>!i.payload && (!i.employee || !i.category || !i.title.trim()))) return notice('Informe colaborador, categoria e título em todos os documentos antes de cadastrar.',true);
        busy=true;notice('Cadastrando documentos e disponibilizando para assinatura…');render();
        const version=generation;
        try {
            for(const item of pending) {
                if(version!==generation || !getIdentity()?.admin) break;
                item.state='sending';item.error='';render();
                try {
                    if(!item.payload) {
                        const pdf=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Não foi possível ler o arquivo.'));reader.readAsDataURL(item.file);});
                        const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
                        item.payload={id:item.id,employee_id:item.employee,kind:'external',category_id:item.category,document_title:item.title.trim(),period:today.slice(0,7)+'-01',received_on:today,pdf};
                    }
                    if(version!==generation) break;
                    await apiJson('receipts',item.payload);
                    item.state='sent';item.payload=null;
                } catch(e) {
                    item.state='ready';
                    // Preserve the exact payload after ambiguous failures to prevent duplicate sending.
                    if(e.status && e.status<500 && e.status!==429) item.payload=null;
                    item.error=e.message+(item.payload?' Tente cadastrar novamente para confirmar o mesmo envio.':'');
                }
            }
        } finally {
            if(version===generation) {
                busy=false;render();const failed=queue.some(i=>i.state!=='sent');
                notice(failed?'Alguns documentos não foram enviados. Confira os avisos e tente novamente; os enviados não serão duplicados.':'Todos os documentos foram enviados para assinatura. Acompanhe-os no histórico.',failed);
            }
        }
    }
    function clear() { ++generation;queue.forEach(i=>URL.revokeObjectURL(i.url));queue=[];busy=false;categories=[];render();notice(''); }
    function bind() {
        $('external-files').onchange=e=>{addFiles(e.target.files);e.target.value='';};
        const zone=$('external-dropzone');
        zone.ondragover=e=>{e.preventDefault();zone.classList.add('drag-over');};
        zone.ondragleave=()=>zone.classList.remove('drag-over');
        zone.ondrop=e=>{e.preventDefault();zone.classList.remove('drag-over');addFiles(e.dataTransfer.files);};
        $('external-send').onclick=send;
        $('external-clear').onclick=()=>{if(!busy){queue.forEach(i=>URL.revokeObjectURL(i.url));queue=[];render();notice('');}};
        $('external-category').onchange=()=>{queue.filter(i=>i.state!=='sent' && !i.payload).forEach(i=>{i.category=$('external-category').value;});render();};
        $('external-add-category').onclick=async()=>{
            if(busy || !getIdentity()?.admin) return;
            const name=$('external-new-category').value.trim();if(!name) return notice('Digite o nome da nova categoria.',true);
            const version=generation;busy=true;render();
            try {
                const {category}=await apiJson('document-categories',{name});
                if(version!==generation) return;
                categories.push(category);categories.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
                categoryOptions($('external-category'),category.id);
                queue.filter(i=>i.state!=='sent' && !i.payload).forEach(i=>{i.category=category.id;});
                $('external-new-category').value='';notice('Categoria cadastrada e aplicada aos documentos ainda não enviados.');
            } catch(e) {if(version===generation) notice(e.message,true);}
            finally {if(version===generation){busy=false;render();}}
        };
        window.addEventListener('beforeunload',event=>{if(queue.some(i=>i.state!=='sent')){event.preventDefault();event.returnValue='';}});
    }
    return {load,clear,bind};
}
