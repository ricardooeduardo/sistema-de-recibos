# Central de colaboradores

Na aba **Colaboradores**, o formulário permite informar regime (presencial, híbrido ou remoto), quantidade semanal de dias em casa e no escritório, dias fixos presenciais, cidade de residência, escritório habitual, VR, VT, Bolsa Auxílio e outros valores mensais nomeados.

**Equipe & Benefícios** apresenta totais por regime, benefícios e filtros por nome, cidade, regime e escritório. **Central de Localização & Realocações** consulta uma data e combina a escala atual com as exceções registradas. Uma realocação altera somente aquela data, sem mudar o escritório habitual. É possível editar a troca e desfazê-la. A edição conserva pessoa e data; para mudar esses campos, remova a troca e crie outra.

A localização é prevista, não um registro de ponto ou geolocalização. Escalas híbridas sem dias definidos aparecem como “Escala a definir”. Alterar a escala habitual recalcula a previsão nas consultas; a central não mantém versões históricas da escala contratual. Os registros de realocação conservam a origem registrada e o destino por data.

Os valores de benefícios são mensais e não efetuam pagamentos. No módulo de benefícios, o botão para carregar os valores cadastrados permite reaproveitá-los no preparo do recibo.

## Implantação e validação

A migração `supabase/migrations/202612140001_employee_location_benefits.sql` foi aplicada ao projeto `rlvumzfuramrtkrkwfof` em 14/12/2026. Não repetir nesse projeto. Ela preserva os colaboradores existentes, adiciona campos opcionais e cria `employee_relocations` com RLS. Alterações são exclusivas de administradores através das funções do servidor; cada colaborador pode consultar somente seus próprios registros.

Validação: 27 testes automatizados e build de produção aprovados, incluindo restrições de benefícios/dias, realocação por data, controle de acesso e preservação dos fluxos de documentos. Conferência visual local com dados fictícios. Nenhuma realocação ou benefício real foi preenchido durante a implementação.
