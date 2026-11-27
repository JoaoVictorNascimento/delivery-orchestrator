/* Legacy English screens: translate UI labels without changing domain IDs or filter values. */
window.DOTranslate=()=>{
 if(!['overview','delivery-details','action-center','execution-inspector','findings'].includes(document.body.dataset.page)||localStorage.getItem('do-lang')!=='pt')return;
 const dict=Object.fromEntries(`ENGINEERING CONTROL CENTER|CENTRAL DE CONTROLE DE ENGENHARIA
Engineering overview|Visão geral de engenharia
Track your deliveries. Focus on what needs your attention.|Acompanhe suas entregas. Priorize o que precisa da sua atenção.
All projects|Todos os projetos
Active deliveries|Entregas ativas
Action required|Ações necessárias
Completed|Concluído
Agents running|Agentes em execução
Across selected projects|Nos projetos selecionados
Awaiting your decision|Aguardando sua decisão
In this demo dataset|Nesta demonstração
Current local execution|Execução local atual
Your attention is needed|Sua atenção é necessária
You’re all caught up|Tudo em dia
No pending decisions in this project.|Nenhuma decisão pendente neste projeto.
Review actions|Revisar ações
Deliveries|Entregas
Recent activity|Atividade recente
Latest events|Últimos eventos
Delivery activity|Atividade das entregas
Completed · last 7 days|Concluídas · últimos 7 dias
All|Todos
Active|Ativas
Needs attention|Requer atenção
Running|Em execução
Awaiting validation|Aguardando validação
Awaiting target|Aguardando destino
Awaiting decision|Aguardando decisão
Monitoring|Monitorando
Ready to publish|Pronto para publicar
Changes requested|Ajustes solicitados
Merge ready|Pronto para merge
Verifying latest SHA|Verificando SHA mais recente
Offline synchronization|Sincronização offline
Access control update|Atualização de controle de acesso
Event store validation|Validação do armazenamento de eventos
Authorization regression|Regressão de autorização
Human validation|Validação humana
Local review|Revisão local
External review|Revisão externa
Branch selection|Seleção de branch
Review findings|Revisar apontamentos
Pipeline diagnosis|Diagnóstico de pipeline
Learning completed|Aprendizado concluído
Execution preview|Prévia de execução
Open full workflow|Abrir fluxo completo
Open branch decision|Abrir decisão de branch
Open finding decision|Abrir decisão de apontamento
Open pipeline diagnosis|Abrir diagnóstico de pipeline
Read-only summary. Open the linked module for details.|Resumo somente leitura. Abra o módulo vinculado para detalhes.
DELIVERY / DX-028|ENTREGA / DX-028
Pause|Pausar
Resume|Retomar
Review cycle|Ciclo de revisão
Findings addressed|Apontamentos tratados
Local tests|Testes locais
Published pipeline|Pipeline publicada
Passed|Aprovado
Workflow|Fluxo de trabalho
Activity|Atividade
Commits|Commits
Findings|Apontamentos
Pipeline|Pipeline
Learning|Aprendizado
Cycle 01 · Previous|Ciclo 01 · Anterior
Cycle 02 · Current|Ciclo 02 · Atual
Historical snapshot|Snapshot histórico
Current execution|Execução atual
Focus active|Focar etapa ativa
Fit view|Enquadrar fluxo
PREPARE & PUBLISH|PREPARAR E PUBLICAR
REVIEW & CORRECT|REVISAR E CORRIGIR
PUBLISH & VERIFY|PUBLICAR E VERIFICAR
NEXT REVIEW CYCLE ↻|PRÓXIMO CICLO DE REVISÃO ↻
Governance|Governança
Commits & MR|Commits e MR
Monitor GitLab|Monitorar GitLab
Pipeline checks|Verificações de pipeline
Correct & test|Corrigir e testar
Commit & push|Commit e push
Quality gate|Critérios de qualidade
Project rules loaded|Regras do projeto carregadas
Finding completed|Finding concluída
MR !142 created|MR !142 criado
External review received|Revisão externa recebida
4 findings confirmed|4 apontamentos confirmados
Published SHA passed|SHA publicado aprovado
32 local tests passed|32 testes locais aprovados
Awaiting your tests|Aguardando seus testes
Pending approval|Aguardando aprovação
Awaiting latest review|Aguardando revisão mais recente
Pending final gate|Aguardando critérios finais
STEP INSPECTOR|INSPETOR DE ETAPA
Duration|Duração
Executor|Executor
Changed files|Arquivos alterados
Local snapshot|Snapshot local
Published SHA|SHA publicado
CI validated SHA|SHA validado pelo CI
Code snapshots|Snapshots do código
Latest activity|Última atividade
Review corrections →|Validar correções →
View execution evidence|Ver evidências de execução
Drag to pan · scroll to zoom|Arraste para mover · role para ampliar
Pending|Pendente
Human action|Ação humana
Action Center|Central de ações
WORKSPACE|ESPAÇO DE TRABALHO
Review decisions that require your attention. Stay in control of every delivery.|Revise decisões que precisam da sua atenção. Mantenha o controle das entregas.
Reset demo|Reiniciar demonstração
Awaiting decision|Aguardando decisão
Across all projects|Em todos os projetos
Functional checks required|Validação funcional necessária
Branch decisions|Decisões de branch
Target selection required|Seleção de destino necessária
Decisions recorded|Decisões registradas
This demo session|Nesta demonstração
Decided|Decididas
Decision inbox|Caixa de decisões
Decision history|Histórico de decisões
Validate review corrections|Validar correções da revisão
Select target branch|Selecionar branch de destino
Review proposed finding dismissal|Avaliar descarte de apontamento
Review learning candidate|Avaliar aprendizado candidato
Validation|Validação
Exception|Exceção
Blocking|Bloqueando
Local validation evidence|Evidências de validação local
Typecheck|Verificação de tipos
Unit tests|Testes unitários
Finding recheck|Revisão Finding
No blocking findings|Nenhum apontamento bloqueante
Manual test checklist|Checklist de testes manuais
Test in your development environment, then confirm each scenario.|Teste no ambiente de desenvolvimento e confirme cada cenário.
Offline changes persist after closing the app|Alterações offline persistem após fechar o aplicativo
Synchronization resumes after reconnecting|A sincronização retoma após reconectar
Repeated synchronization does not duplicate records|Sincronizações repetidas não duplicam registros
Eligible remote branches|Branches remotas elegíveis
Integration branch · default target|Branch de integração · destino padrão
Release branch · protected target|Branch de release · destino protegido
Agent justification|Justificativa do agente
Decision note|Observação da decisão
(required for rejection)|(obrigatória para rejeição)
Request changes|Solicitar ajustes
Reject|Rejeitar
Approve validation|Aprovar validação
Confirm target|Confirmar destino
Approve dismissal|Aprovar descarte
Approve learning|Aprovar aprendizado
Approved|Aprovado
Rejected|Rejeitado
Decision recorded|Decisão registrada
Functional validation approved|Validação funcional aprovada
Duplicate dismissal approved|Descarte de duplicado aprovado
Learning approved|Aprendizado aprovado
No additional note|Sem observação adicional
Verified learning candidate|Aprendizado candidato verificado
Verified SHA|SHA verificado
Execution Inspector|Inspetor de execução
Execution status|Status da execução
Elapsed duration|Tempo decorrido
Recorded spans|Spans registrados
Failed spans|Spans com falha
Errors only|Somente erros
Show all spans|Mostrar todos os spans
Operation|Operação
Execution trace|Rastreamento da execução
SPAN INSPECTOR|INSPETOR DE SPAN
Provider|Provedor
Tool|Ferramenta
Started|Início
Parent|Pai
Token usage|Uso de tokens
Unavailable|Indisponível
Error diagnosis|Diagnóstico do erro
Execution evidence|Evidência de execução
Logs|Logs
Tool calls|Chamadas de ferramentas
Inputs & outputs|Entradas e saídas
Artifacts|Artefatos
Retry history|Histórico de tentativas
Succeeded|Concluído com sucesso
Failed|Falhou
Export trace ↓|Exportar trace ↓
ENGINEERING|ENGENHARIA
Findings & Corrections|Apontamentos e correções
Track review findings, correction outcomes and recurring issues.|Acompanhe apontamentos, resultados de correção e problemas recorrentes.
Total findings|Total de apontamentos
All review outcomes|Todos os resultados da revisão
Open findings|Apontamentos em aberto
Pending or in progress|Pendentes ou em andamento
Resolved|Resolvidos
Verified corrections|Correções verificadas
Recurring|Recorrentes
Known issue patterns|Padrões de problemas conhecidos
All severities|Todas as severidades
All sources|Todas as origens
All deliveries|Todas as entregas
All cycles|Todos os ciclos
High|Alta
Medium|Média
Low|Baixa
High severity|Severidade alta
Medium severity|Severidade média
Low severity|Severidade baixa
Correcting|Em correção
Awaiting verification|Aguardando verificação
Dismissed|Descartado
Confirmed|Confirmado
Proposed duplicate|Possível duplicado
Overview|Visão geral
Evidence|Evidências
History|Histórico
Agent assessment|Avaliação do agente
Correction plan|Plano de correção
Traceability|Rastreabilidade
Source|Origem
Attempts|Tentativas
Published commit|Commit publicado
Attributed tokens|Tokens atribuídos
Not published|Não publicado
Not reported|Não informado
Affected file reference|Referência do arquivo afetado
Validation evidence|Evidências de validação
Local checks|Validações locais
Published verification|Verificação publicada
Not confirmed|Não confirmado
Not verified|Não verificado
Not recorded|Não registrado
Commit reference|Referência do commit
Finding history|Histórico do apontamento
Learning signal|Sinal de aprendizado
Open decision|Abrir decisão`.split('\n').map(x=>x.split('|')));
 const translate=x=>{let t=x.trim();if(dict[t])return x.replace(t,dict[t]);for(const prefix of ['● ','✓ ','◷ ','○ ','! ','Ⅱ '])if(t.startsWith(prefix)&&dict[t.slice(prefix.length)])return x.replace(t,prefix+dict[t.slice(prefix.length)]);return x.replace(/^(\s*)(\d+) deliveries(\s*)$/,'$1$2 entregas$3').replace(/^(\s*)(\d+) findings(\s*)$/,'$1$2 apontamentos$3').replace(/^(\s*)(\d+) actions(\s*)$/,'$1$2 ações$3').replace(/\bCycle (\d+)\b/g,'Ciclo $1');};
 const walk=root=>{if(root.nodeType===1&&root.matches('script,style,svg,textarea,input,code,.mono,#nav,.u-global,.u-journey'))return;if(root.nodeType===3){const parent=root.parentElement;if(!parent||parent.closest('script,style,svg,textarea,input,code,.mono,#nav,.u-global,.u-journey'))return;if(parent.tagName==='OPTION'&&!parent.hasAttribute('value'))parent.value=parent.textContent;const next=translate(root.nodeValue);if(next!==root.nodeValue)root.nodeValue=next;return}for(const ch of Array.from(root.childNodes||[]))walk(ch)};walk(document.body);new MutationObserver(ms=>{for(const m of ms){if(m.type==='characterData')walk(m.target);else for(const n of m.addedNodes)walk(n)}}).observe(document.body,{childList:true,subtree:true,characterData:true});
};
