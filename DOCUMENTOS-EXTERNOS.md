# Documentos externos

A administração acessa **Documentos externos**, seleciona a categoria do lote e anexa até 50 PDFs de até 3 MB cada. Cada cartão mostra a prévia, o título, o colaborador e a categoria individual. A categoria do lote é aplicada aos novos arquivos; alterá-la aplica a seleção aos arquivos ainda não enviados. É possível cadastrar novas categorias compartilhadas.

**Cadastrar e enviar para assinatura** exige os dados de todos os arquivos pendentes. Cada arquivo cadastrado fica imediatamente disponível na conta do destinatário, sem passar por rascunho. O sistema não envia e-mail: o envio é a disponibilização no portal. Documentos externos aparecem no histórico e no calendário com fundo verde e identificação textual, inclusive depois de assinados. Mês de referência e data são os do cadastro, no horário de Brasília.

Os arquivos selecionados ficam na memória do navegador até o cadastro; recarregar ou sair encerra essa seleção. Cada envio usa um identificador estável para que a repetição após falhas de rede não duplique o documento. Arquivos enviados com sucesso ficam bloqueados para edição nessa lista. Limpar ou ocultar cartões não exclui documentos cadastrados.

O armazenamento continua privado. A assinatura exige o CPF do destinatário e aceite da declaração de leitura e recebimento do documento, com horário do servidor e SHA-256 do original. O PDF assinado inclui o registro de assinatura. Documentos externos não declaram recebimento de valor monetário.

## Implantação

A migração `supabase/migrations/202612090001_external_documents.sql` foi aplicada em 09/12/2026 ao projeto `rlvumzfuramrtkrkwfof`, após as duas migrações anteriores. Não executar novamente nesse projeto. A consulta confirmou Comprovante, Recibos, Informativo e Holerite.

Publicar o frontend e as funções Netlify juntos após a migração. As variáveis e o bucket privado existentes são reutilizados.

## Validação

`npm test`: validação de metadados e PDF, envio imediato, repetição idempotente, rejeição de categoria inexistente, isolamento por colaborador e correspondência entre declaração apresentada e registrada. A prévia local usa dados fictícios e não envia documentos reais.
