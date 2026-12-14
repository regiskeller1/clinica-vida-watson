// Gera o JSON das Actions do bot "Clínica Vida" para importar no watsonx Orchestrate
// (AI assistant builder > Actions > Global settings > Upload/Download).
// Rodar: npm run actions  ->  watson/clinica-vida-actions.json
import { writeFileSync } from 'node:fs';

// IDs da custom extension na instância do Watson. Mudam a cada importação ou Replace do OpenAPI:
// pegue os valores novos em catalog/integrations/{CATALOGO} (veja o README).
const CATALOGO = 'fb2c4bba-c6e6-4aca-99d0-8b575b8dce9d';
const OPS = {
    buscarPaciente: { path: '/pacientes/{cpf}', method: 'GET', hash: '2bff77e6bbf44d93a55211045e2c2809d22b06edefb1d392f8b22c9e66140cc5' },
    consultasDoPaciente: { path: '/pacientes/{cpf}/agendamentos', method: 'GET', hash: 'e93d071445d5a8044a464dbecc0a01c98a5f4b4c1ee0e5fe7dc50f9053f5cd39' },
    horariosDisponiveis: { path: '/horarios', method: 'GET', hash: '6d0ab30eb49b0d9266885752c3c49cb2559b4afc05d3c31299a8002b711eaa58' },
    agendarConsulta: { path: '/agendamentos', method: 'POST', hash: '67070a2a8846c9f11246f6d94b04aff903717af73bf03f743c8bc43945b94579' },
    cancelarConsulta: { path: '/cancelamentos', method: 'POST', hash: 'fdce9666ef64e0f1f0a7e51dabc80421b48b450cb4b57f11b522462e82b56994' }
};

// ---------- blocos do formato de Actions ----------

// Texto do bot: strings viram scalar; objetos ({ variable, variable_path }) entram como estão.
function texto(...partes) {
    return {
        values: [{ text_expression: { concat: partes.map(p => (typeof p === 'string' ? { scalar: p } : p)) } }],
        response_type: 'text',
        selection_policy: 'sequential'
    };
}
const saida = (...respostas) => ({ generic: respostas });
const botoes = (...rotulos) => ({
    options: rotulos.map(label => ({ label, value: { input: { text: label } } })),
    response_type: 'option',
    repeat_on_reprompt: true
});
const v = (variable, variable_path) => (variable_path ? { variable, variable_path } : { variable });
const igual = (a, valor) => ({ eq: [a, { scalar: valor }] });
const falhou = resultado => igual(v(resultado, 'success'), false);

const atendente = {
    type: 'connect_to_agent',
    response: {
        transfer_info: { target: {} },
        agent_available: { message: 'Vou te passar para alguém da nossa equipe.' },
        agent_unavailable: { message: 'Nossa equipe atende de segunda a sexta, das 8h às 18h. Deixe sua mensagem que retornamos.' },
        message_to_human_agent: ''
    }
};

function chamar(operacao, mapeamento, resultado) {
    const op = OPS[operacao];
    return {
        type: 'callout',
        callout: {
            path: op.path,
            type: 'integration_interaction',
            method: op.method,
            internal: { spec_hash_id: op.hash, match_scenario: 10, catalog_item_id: CATALOGO },
            request_mapping: mapeamento,
            result_variable: resultado
        }
    };
}
const parametros = pares => Object.entries(pares).map(([parameter, value]) => ({ value, parameter }));

// Pergunta com resposta validada por entidade (opções ou regex): repete 2x e depois cai no fallback.
function validacao(mensagem) {
    return [
        {
            type: 'not_found',
            title: 'validation_not_found_handler',
            output: saida(texto(mensagem)),
            handler: 'validation_not_found_handler',
            resolver: { type: 'prompt_again' },
            next_handler: 'validation_not_found_max_tries_handler'
        },
        { type: 'not_found_max_tries', handler: 'validation_not_found_max_tries_handler', resolver: { type: 'fallback' } }
    ];
}

// Monta a action: encadeia next_step e declara as variáveis de cada step e de cada chamada.
function action({ id, titulo, intent, proxima, steps }) {
    const variaveis = [];
    steps.forEach((s, i) => {
        s.type = 'standard';
        s.variable = s.step;
        s.handlers = s.handlers || [];
        // O Watson não desenha botões só pela entidade da pergunta: os valores viram botões na saída do step.
        if (rotulos[s.question?.entity]) s.output.generic.push(botoes(...rotulos[s.question.entity]));
        if (i < steps.length - 1) s.next_step = steps[i + 1].step;
        variaveis.push({ title: s.titulo || s.step, privacy: { enabled: false }, variable: s.step, data_type: 'any' });
        if (s.resolver.type === 'callout') variaveis.push({ privacy: { enabled: false }, variable: s.resolver.callout.result_variable, data_type: 'any' });
        delete s.titulo;
    });
    return {
        type: 'standard',
        steps,
        title: titulo,
        action: id,
        boosts: [],
        handlers: [],
        condition: { intent },
        variables: variaveis,
        launch_mode: 'learning',
        next_action: proxima,
        disambiguation_opt_out: false
    };
}

// ---------- entidades (respostas por botão e regex do CPF) ----------

const opcoes = (entity, valores) => ({
    entity,
    values: valores.map(([value, ...synonyms]) => ({ type: 'synonyms', value, synonyms })),
    fuzzy_match: true
});
const entidades = [
    { entity: 'danger_words', values: [], fuzzy_match: false },
    { entity: 'profane_words', values: [], fuzzy_match: false },
    { entity: 'sys-yes-no', values: [] },
    {
        entity: 'entity_cpf',
        values: [{ type: 'patterns', value: 'cpf', patterns: ['\\d{3}\\.?\\d{3}\\.?\\d{3}-?\\d{2}'] }],
        fuzzy_match: false
    },
    opcoes('entity_convenio', [
        ['Particular', 'sem convênio', 'sem convenio', 'particular'],
        ['Saúde Mais', 'saude mais', 'saúde+'],
        ['Vida Plena', 'vida plena']
    ]),
    opcoes('entity_especialidade', [
        ['Clínico geral', 'clinico', 'clínico', 'clinico geral', 'geral'],
        ['Cardiologia', 'cardiologista', 'coração', 'cardio'],
        ['Dermatologia', 'dermatologista', 'pele', 'dermato'],
        ['Pediatria', 'pediatra', 'criança'],
        ['Ginecologia', 'ginecologista', 'gineco']
    ]),
    opcoes('entity_horario', [['1', 'um', 'primeiro'], ['2', 'dois', 'segundo'], ['3', 'três', 'tres', 'terceiro'], ['4', 'quatro', 'quarto']]),
    opcoes('entity_cancelar', [
        ['1', 'um', 'primeira'],
        ['2', 'dois', 'segunda'],
        ['3', 'três', 'tres', 'terceira'],
        ['Não, só consultar', 'não', 'nao', 'só consultar', 'nenhuma']
    ]),
    opcoes('entity_sim_nao', [
        ['Sim', 'sim', 's', 'confirmo', 'isso', 'pode', 'ok'],
        ['Não', 'nao', 'não', 'n', 'cancela', 'não quero']
    ])
];

const rotulos = Object.fromEntries(
    entidades.filter(e => e.values.length && e.values.every(x => x.type === 'synonyms')).map(e => [e.entity, e.values.map(x => x.value)])
);

const perguntaCpf =(step, mensagem) => ({
    step,
    titulo: 'CPF',
    output: saida(texto(mensagem)),
    question: { entity: 'entity_cpf', max_tries: 3 },
    handlers: validacao('Não reconheci o CPF. Digite os 11 números, com ou sem pontos (ex.: 123.456.789-09).'),
    resolver: { type: 'continue' }
});

// ---------- Action 1: Agendar consulta ----------

const agendar = action({
    id: 'action_10001',
    titulo: 'Agendar consulta',
    intent: 'action_10001_intent_20001',
    proxima: 'action_10002',
    steps: [
        perguntaCpf('step_101', 'Para começar, me informe seu CPF (só números ou com pontos).'),
        {
            step: 'step_102',
            titulo: 'Busca paciente',
            resolver: chamar('buscarPaciente', { path: parametros({ cpf: v('step_101') }) }, 'step_102_result_1')
        },
        {
            step: 'step_103',
            titulo: 'Erro na busca',
            condition: falhou('step_102_result_1'),
            output: saida(texto('Nosso sistema de cadastro está fora do ar agora. Vou te passar para um atendente.')),
            resolver: atendente
        },
        {
            step: 'step_104',
            titulo: 'Paciente cadastrado',
            condition: igual(v('step_102_result_1', 'body.encontrado'), true),
            output: saida(texto('Olá, ', v('step_102_result_1', 'body.primeiro_nome'), '! Vi aqui que seu convênio é ', v('step_102_result_1', 'body.convenio_nome'), '.')),
            resolver: { type: 'continue' }
        },
        {
            step: 'step_105',
            titulo: 'Nome (primeira consulta)',
            condition: igual(v('step_102_result_1', 'body.encontrado'), false),
            output: saida(texto('É sua primeira consulta com a gente. Qual o seu nome completo?')),
            question: { free_text: true },
            resolver: { type: 'continue' }
        },
        {
            step: 'step_106',
            titulo: 'Convênio (primeira consulta)',
            condition: igual(v('step_102_result_1', 'body.encontrado'), false),
            output: saida(texto('A consulta será particular ou por convênio?')),
            question: { entity: 'entity_convenio', max_tries: 3 },
            handlers: validacao('Escolha uma das opções: Particular, Saúde Mais ou Vida Plena.'),
            resolver: { type: 'continue' }
        },
        {
            step: 'step_107',
            titulo: 'Especialidade',
            output: saida(texto('Qual especialidade você procura?')),
            question: { entity: 'entity_especialidade', max_tries: 3 },
            handlers: validacao('Escolha uma especialidade da lista.'),
            resolver: { type: 'continue' }
        },
        {
            step: 'step_108',
            titulo: 'Busca horários',
            resolver: chamar(
                'horariosDisponiveis',
                { query: parametros({ especialidade: v('step_107'), convenio: v('step_106'), cpf: v('step_101') }) },
                'step_108_result_1'
            )
        },
        {
            step: 'step_109',
            titulo: 'Erro nos horários',
            condition: falhou('step_108_result_1'),
            output: saida(texto('Não consegui consultar a agenda agora. Vou te passar para um atendente.')),
            resolver: atendente
        },
        {
            step: 'step_110',
            titulo: 'Sem horário',
            condition: igual(v('step_108_result_1', 'body.total'), 0),
            output: saida(texto('Não há horário de ', v('step_108_result_1', 'body.especialidade'), ' pelo convênio ', v('step_108_result_1', 'body.convenio'), ' nos próximos 14 dias. Quer falar com um atendente para entrar na lista de espera?')),
            question: { entity: 'entity_sim_nao', max_tries: 3 },
            handlers: validacao('Responda Sim ou Não.'),
            resolver: { type: 'continue' }
        },
        {
            step: 'step_111',
            titulo: 'Lista de espera',
            condition: igual(v('step_110'), 'Sim'),
            output: saida(texto('Certo, vou te passar para a equipe incluir você na lista de espera.')),
            resolver: atendente
        },
        {
            step: 'step_112',
            titulo: 'Sem horário: fim',
            condition: igual(v('step_108_result_1', 'body.total'), 0),
            output: saida(texto('Tudo bem. Se quiser tentar outra especialidade, é só escrever "agendar consulta".')),
            resolver: { type: 'end_action' }
        },
        {
            step: 'step_113',
            titulo: 'Escolha do horário',
            output: saida(texto('Próximos horários de ', v('step_108_result_1', 'body.especialidade'), ' (', v('step_108_result_1', 'body.convenio'), '):\n', v('step_108_result_1', 'body.lista'), '\n\nQual número você prefere?')),
            question: { entity: 'entity_horario', max_tries: 3 },
            handlers: validacao('Escolha o número de um dos horários da lista.'),
            resolver: { type: 'continue' }
        },
        {
            step: 'step_114',
            titulo: 'Confirmação',
            output: saida(texto('Confirma a consulta de ', v('step_108_result_1', 'body.especialidade'), ' no horário ', v('step_113'), ' da lista?')),
            question: { entity: 'entity_sim_nao', max_tries: 3 },
            handlers: validacao('Responda Sim ou Não.'),
            resolver: { type: 'continue' }
        },
        {
            step: 'step_115',
            titulo: 'Não confirmou',
            condition: igual(v('step_114'), 'Não'),
            output: saida(texto('Sem problema, nada foi agendado. Se quiser recomeçar, é só escrever "agendar consulta".')),
            resolver: { type: 'end_action' }
        },
        {
            step: 'step_116',
            titulo: 'Agendar',
            resolver: chamar(
                'agendarConsulta',
                {
                    body: parametros({
                        cpf: v('step_101'),
                        nome: v('step_105'),
                        convenio: v('step_106'),
                        opcao: v('step_113'),
                        ids: v('step_108_result_1', 'body.ids')
                    })
                },
                'step_116_result_1'
            )
        },
        {
            step: 'step_117',
            titulo: 'Erro ao agendar',
            condition: falhou('step_116_result_1'),
            output: saida(texto('Não consegui agendar: o horário pode ter acabado de ser ocupado. Vou te passar para um atendente finalizar com você.')),
            resolver: atendente
        },
        {
            step: 'step_118',
            titulo: 'Agendado',
            output: saida(texto(
                'Consulta agendada! ✅\nProtocolo: ', v('step_116_result_1', 'body.protocolo'),
                '\n', v('step_116_result_1', 'body.especialidade'), ': ', v('step_116_result_1', 'body.descricao'),
                '\nConvênio: ', v('step_116_result_1', 'body.convenio'),
                '\n\n', v('step_116_result_1', 'body.orientacoes'),
                '\nVocê receberá um lembrete 24h antes.'
            )),
            resolver: { type: 'end_action' }
        }
    ]
});

// ---------- Action 2: Minhas consultas (consultar e cancelar) ----------

const minhas = action({
    id: 'action_10002',
    titulo: 'Minhas consultas',
    intent: 'action_10002_intent_20002',
    proxima: 'fallback',
    steps: [
        perguntaCpf('step_201', 'Para ver suas consultas, me informe seu CPF.'),
        {
            step: 'step_202',
            titulo: 'Busca consultas',
            resolver: chamar('consultasDoPaciente', { path: parametros({ cpf: v('step_201') }) }, 'step_202_result_1')
        },
        {
            step: 'step_203',
            titulo: 'Erro na busca',
            condition: falhou('step_202_result_1'),
            output: saida(texto('Não consegui consultar a agenda agora. Vou te passar para um atendente.')),
            resolver: atendente
        },
        {
            step: 'step_204',
            titulo: 'Nenhuma consulta',
            condition: igual(v('step_202_result_1', 'body.total'), 0),
            output: saida(texto('Você não tem consultas marcadas. Para marcar, é só escrever "agendar consulta".')),
            resolver: { type: 'end_action' }
        },
        {
            step: 'step_205',
            titulo: 'Lista e pergunta se cancela',
            output: saida(texto('Suas consultas:\n', v('step_202_result_1', 'body.lista'), '\n\nQuer cancelar alguma? Escolha o número ou "Não, só consultar".')),
            question: { entity: 'entity_cancelar', max_tries: 3 },
            handlers: validacao('Escolha o número da consulta ou "Não, só consultar".'),
            resolver: { type: 'continue' }
        },
        {
            step: 'step_206',
            titulo: 'Só consultar',
            condition: igual(v('step_205'), 'Não, só consultar'),
            output: saida(texto('Certo! Se precisar remarcar ou cancelar, é só chamar.')),
            resolver: { type: 'end_action' }
        },
        {
            step: 'step_207',
            titulo: 'Confirma cancelamento',
            output: saida(texto('Confirma o cancelamento da consulta ', v('step_205'), '?')),
            question: { entity: 'entity_sim_nao', max_tries: 3 },
            handlers: validacao('Responda Sim ou Não.'),
            resolver: { type: 'continue' }
        },
        {
            step: 'step_208',
            titulo: 'Mantém consulta',
            condition: igual(v('step_207'), 'Não'),
            output: saida(texto('Ok, sua consulta continua marcada.')),
            resolver: { type: 'end_action' }
        },
        {
            step: 'step_209',
            titulo: 'Cancelar',
            resolver: chamar('cancelarConsulta', { body: parametros({ cpf: v('step_201'), opcao: v('step_205') }) }, 'step_209_result_1')
        },
        {
            step: 'step_210',
            titulo: 'Erro ao cancelar',
            condition: falhou('step_209_result_1'),
            output: saida(texto('Não encontrei essa consulta para cancelar. Vou te passar para um atendente.')),
            resolver: atendente
        },
        {
            step: 'step_211',
            titulo: 'Cancelada',
            output: saida(texto('Consulta cancelada: ', v('step_209_result_1', 'body.descricao'), ' (protocolo ', v('step_209_result_1', 'body.protocolo'), '). O horário voltou para a agenda.')),
            resolver: { type: 'end_action' }
        }
    ]
});

// ---------- Actions de sistema (mesmas do export, com textos da clínica) ----------

const fluxoAtendente = mensagem => ({ type: 'standard', output: saida(texto(mensagem)), handlers: [], resolver: atendente });

const boasVindas = {
    type: 'standard',
    steps: [{
        step: 'step_001',
        type: 'standard',
        output: saida(
            texto('Olá! Sou a assistente virtual da Clínica Vida. Posso agendar, consultar ou cancelar sua consulta.\n⚠️ Em caso de emergência, ligue 192 ou procure o pronto-socorro mais próximo.'),
            botoes('Agendar consulta', 'Minhas consultas', 'Falar com atendente')
        ),
        handlers: [],
        resolver: { type: 'end_action' },
        variable: 'step_001'
    }],
    title: 'Greet customer',
    action: 'welcome',
    boosts: [],
    handlers: [],
    condition: { expression: 'welcome' },
    variables: [{ variable: 'step_001', data_type: 'any' }],
    next_action: 'action_10001',
    disambiguation_opt_out: true
};

const semEntender = {
    type: 'standard',
    steps: [
        {
            step: 'step_001',
            type: 'standard',
            output: saida(texto('Não entendi. Posso agendar, consultar ou cancelar consultas.'), botoes('Agendar consulta', 'Minhas consultas', 'Falar com atendente')),
            handlers: [],
            resolver: { type: 'end_action' },
            variable: 'step_001',
            condition: { lte: [{ system_variable: 'no_action_matches_count' }, { scalar: 3 }] },
            next_step: 'step_002'
        },
        {
            step: 'step_002',
            type: 'standard',
            output: saida({ values: [{ text: '' }], response_type: 'text', selection_policy: 'sequential' }),
            handlers: [],
            resolver: { type: 'invoke_another_action_and_end', invoke_action: { action: 'fallback', policy: 'default', parameters: null, result_variable: 'step_002_result_1', ignore_end_action_steps: false } },
            variable: 'step_002',
            condition: { gt: [{ system_variable: 'no_action_matches_count' }, { scalar: 3 }] }
        }
    ],
    title: 'No matches',
    action: 'anything_else',
    boosts: [],
    handlers: [],
    condition: { expression: 'anything_else' },
    variables: [{ variable: 'step_001', data_type: 'any' }, { variable: 'step_002', data_type: 'any' }, { variable: 'step_002_result_1', data_type: 'any' }],
    disambiguation_opt_out: true
};

const motivos = [
    ['digression_failure', 'Failed to confirm topic return', 'Desculpe, não consegui confirmar se você queria voltar ao assunto anterior. Vou te passar para um atendente.'],
    ['step_001', 'Step validation failed', 'Não consegui entender sua resposta. Vou te passar para um atendente.'],
    ['step_002', 'Agent requested', 'Vou te transferir para nossa equipe. Se for emergência, ligue 192.'],
    ['step_003', 'No action matches', 'Não entendi o que você precisa. Vou te passar para um atendente.'],
    ['step_004', 'Danger word detected', 'Vou te passar para alguém da nossa equipe. Se for emergência, ligue 192.'],
    ['step_005', 'Profanity detected', 'Vou te passar para alguém da nossa equipe.']
];
const fallback = {
    type: 'standard',
    steps: motivos.map(([step, motivo, mensagem], i) => ({
        step,
        ...fluxoAtendente(mensagem),
        variable: step,
        condition: { eq: [{ system_variable: 'fallback_reason' }, { scalar: motivo }] },
        ...(i < motivos.length - 1 ? { next_step: motivos[i + 1][0] } : {})
    })),
    title: 'Fallback',
    action: 'fallback',
    boosts: [],
    handlers: [],
    condition: { intent: 'fallback_connect_to_agent' },
    variables: motivos.map(([step]) => ({ variable: step, data_type: 'any' })),
    next_action: 'run_always',
    disambiguation_opt_out: true
};

const palavrasGatilho = {
    type: 'standard',
    steps: [
        {
            step: 'danger_word_detected',
            type: 'standard',
            title: 'Connect to agent',
            handlers: [],
            resolver: { type: 'fallback' },
            variable: 'danger_word_detected_variable',
            condition: { entity: 'danger_words' },
            next_step: 'profanity_detected'
        },
        {
            step: 'profanity_detected',
            type: 'standard',
            title: 'Show warning',
            output: saida(texto('Use o idioma apropriado ao interagir com o assistente.')),
            handlers: [{ type: 'max_hits', handler: 'max_hits_handler', resolver: { type: 'fallback' } }],
            max_hits: 2,
            resolver: { type: 'end_action' },
            variable: 'profanity_detected_variable',
            condition: { entity: 'profane_words' }
        }
    ],
    title: 'Trigger word detected',
    action: 'run_always',
    boosts: [],
    handlers: [],
    variables: [
        { title: 'Profanity detected', variable: 'danger_word_detected_variable', data_type: 'any' },
        { title: 'Profane word detected', variable: 'profanity_detected_variable', data_type: 'any' }
    ],
    next_action: 'anything_else'
};

// ---------- intents (exemplos do que o paciente escreve) ----------

const exemplos = lista => lista.map(text => ({ text }));
const intents = [
    {
        intent: 'action_10001_intent_20001',
        examples: exemplos([
            'Agendar consulta', 'quero marcar uma consulta', 'quero agendar', 'marcar consulta', 'tem horário com cardiologista?',
            'preciso marcar pediatra', 'quero uma consulta com dermatologista', 'preciso de um médico', 'tem vaga para clínico geral?',
            'agendar ginecologista', 'marcar retorno', 'quero remarcar minha consulta'
        ])
    },
    {
        intent: 'action_10002_intent_20002',
        examples: exemplos([
            'Minhas consultas', 'quando é minha consulta?', 'quero cancelar minha consulta', 'desmarcar consulta', 'não vou poder ir',
            'ver meus agendamentos', 'tenho consulta marcada?', 'cancelar agendamento', 'que horas é minha consulta'
        ])
    },
    {
        intent: 'fallback_connect_to_agent',
        examples: exemplos([
            'Falar com atendente', 'quero falar com uma pessoa', 'atendente', 'humano', 'Preciso contatar um atendente',
            'Você pode me conectar com uma pessoa real?', 'estou passando mal', 'tenho uma dúvida sobre meu remédio', 'quero falar com a recepção'
        ]),
        description: 'Solicite um agente humano.'
    }
];

// ---------- skill ----------

const skill = {
    name: 'Clínica Vida',
    type: 'action',
    valid: true,
    status: 'Available',
    language: 'pt-br',
    description: 'Bot de agendamento de consultas da Clínica Vida (dados fictícios)',
    dialog_settings: {},
    workspace: {
        actions: [boasVindas, agendar, minhas, fallback, palavrasGatilho, semEntender],
        intents,
        entities: entidades,
        metadata: { api_version: { major_version: 'v2', minor_version: '2018-11-08' } },
        variables: [],
        data_types: [],
        collections: [],
        counterexamples: [],
        system_settings: {
            variable: { format: { time: { pattern: 'short' }, currency: { fraction_digits: 2 } } },
            auto_learn: { apply: true },
            topic_switch: {
                enabled: true,
                messages: {
                    enable_confirmation: true,
                    confirmation_failure: saida(texto('Desculpe, não entendi, confirme, por favor.')),
                    confirmation_request: saida(
                        texto('Deseja continuar com o assunto anterior: ', { system_variable: 'digressed_from' }, '?'),
                        botoes('Sim', 'Não')
                    )
                },
                max_tries: 3
            },
            disambiguation: {
                prompt: 'Você quis dizer:',
                enabled: true,
                randomize: true,
                max_suggestions: 5,
                suggestion_text_policy: 'title',
                none_of_the_above_prompt: 'Nenhum dos itens acima',
                use_connect_to_support_prompt: 'conectar ao suporte',
                single_answer_clarification_prompt: 'Outra coisa'
            },
            search_routing: { target: 'conversational_search' }
        },
        learning_opt_out: true
    }
};

const destino = new URL('./clinica-vida-actions.json', import.meta.url);
writeFileSync(destino, JSON.stringify(skill, null, 2) + '\n');
console.log('gerado:', destino.pathname, `(${skill.workspace.actions.length} actions)`);
