// Gera docs/fluxograma.excalidraw (abrir em excalidraw.com com Ctrl+O).
// Rodar: npm run fluxograma
import { writeFileSync } from 'node:fs';

const CORES = {
    inicio: ['#c3fae8', '#06b6d4'], pergunta: ['#a5d8ff', '#4a9eed'], api: ['#d0bfff', '#8b5cf6'],
    decisao: ['#fff3bf', '#f59e0b'], sucesso: ['#b2f2bb', '#22c55e'], fim: ['#f1f3f5', '#757575'],
    espera: ['#ffd8a8', '#f59e0b'], humano: ['#ffc9c9', '#ef4444'], moldura: ['transparent', '#868e96']
};
const els = [];
const forma = (type, id, x, y, width, height, cor, texto, fontSize = 18) => els.push({
    type, id, x, y, width, height, backgroundColor: CORES[cor][0], strokeColor: CORES[cor][1],
    label: texto && { text: texto, fontSize }
});
const caixa = (...a) => forma('rectangle', ...a);
const losango = (...a) => forma('diamond', ...a);
const seta = (id, x, y, points, extra = {}) => els.push({ type: 'arrow', id, x, y, points, ...extra });
const vermelha = { strokeColor: '#ef4444' };
const erro = (id, x, y, dy, texto = 'erro') => seta(id, x, y, [[0, 0], [0, dy]], { ...vermelha, strokeStyle: 'dashed', label: { text: texto, fontSize: 16 } });
const txt = (id, x, y, text, fontSize = 18, strokeColor = '#1e1e1e') => els.push({ type: 'text', id, x, y, text, fontSize, strokeColor });

// Grade: cada etapa é uma coluna; ramo 1 em cima, saída para humano no meio, ramo 2 embaixo.
const W = 220, PASSO = 300, X0 = 320;
const col = i => X0 + PASSO * i;
const meio = i => col(i) + W / 2;

function ramo(prefixo, yCentro, nos) {
    nos.forEach(([tipo, cor, texto, fs], i) => {
        const h = tipo === 'losango' ? 120 : 80;
        (tipo === 'losango' ? losango : caixa)(`${prefixo}${i}`, col(i), yCentro - h / 2, W, h, cor, texto, fs);
    });
    for (let i = 0; i < nos.length - 1; i++) {
        const rotulo = nos[i][4];
        seta(`${prefixo}s${i}`, col(i) + W, yCentro, [[0, 0], [PASSO - W, 0]], rotulo ? { label: { text: rotulo, fontSize: 16 } } : {});
    }
}

txt('titulo', -380, -80, 'Clínica Vida: bot de agendamento de consultas (watsonx Orchestrate)', 36);
txt('subtitulo', -380, -25, 'Leitura da esquerda para a direita. Clínica, médicos e pacientes fictícios; API própria ligada ao Watson por custom extension (OpenAPI).', 18, '#495057');

// Início
forma('ellipse', 'paciente', -380, 525, 180, 70, 'pergunta', 'Paciente', 20);
seta('s_ini', -200, 560, [[0, 0], [120, 0]]);
caixa('boasvindas', -80, 495, 280, 130, 'inicio', 'Boas-vindas\nEmergência: ligue 192\nBotões: Agendar,\nMinhas consultas, Atendente');
seta('s_agendar', 60, 495, [[0, 0], [0, -195], [260, -195]]);
txt('t_agendar', 80, 268, 'Agendar');
seta('s_minhas', 60, 625, [[0, 0], [0, 175], [260, 175]]);
txt('t_minhas', 80, 808, 'Minhas consultas');

// Saída para humano, alcançada pelos dois ramos
const fimX = col(9) + W;
caixa('humano', 580, 520, fimX - 580, 80, 'humano',
    'SAÍDA PARA HUMANO: atendente (Connect to agent)\nVai para cá: erro de API, pedido do paciente, 3x sem entender, palavra de risco, "passando mal"', 20);
seta('s_humano', 200, 560, [[0, 0], [380, 0]], { ...vermelha, label: { text: 'Falar com atendente', fontSize: 16 } });

// Ramo 1: Agendar consulta (centro y = 300)
txt('ramo1', X0, 200, 'RAMO 1: AGENDAR CONSULTA (Action 1)', 22, '#1971c2');
ramo('ag', 300, [
    ['caixa', 'pergunta', 'Pede o CPF\n(regex)'],
    ['caixa', 'api', 'API\nbuscarPaciente'],
    ['losango', 'decisao', 'Já tem\ncadastro?', 18, 'Sim'],
    ['caixa', 'pergunta', 'Especialidade\n(lista)'],
    ['caixa', 'api', 'API\nhorariosDisponiveis'],
    ['losango', 'decisao', 'Tem\nhorário?', 18, 'Sim'],
    ['caixa', 'pergunta', 'Mostra horários\nbotões 1 a 4', 18, '1 a 4'],
    ['losango', 'decisao', 'Confirma?', 18, 'Sim'],
    ['caixa', 'api', 'API\nagendarConsulta'],
    ['caixa', 'sucesso', 'Protocolo +\norientações']
]);
txt('t_saudacao', col(2) + W + 6, 322, 'saúda pelo\nnome', 16, '#495057');
// Desvios para cima (resposta "Não")
seta('ag_nao2', meio(2), 240, [[0, 0], [0, -70]], { label: { text: 'Não', fontSize: 16 } });
caixa('ag_novo', col(2), 90, W, 80, 'pergunta', '1ª consulta:\nnome + convênio');
seta('ag_novo_s', col(2) + W, 130, [[0, 0], [190, 0], [190, 130]]);
seta('ag_nao5', meio(5), 240, [[0, 0], [0, -70]], { label: { text: 'Não', fontSize: 16 } });
caixa('ag_espera', col(5), 90, W, 80, 'espera', 'Lista de espera?\nSim: atendente\nNão: encerra', 16);
seta('ag_nao7', meio(7), 240, [[0, 0], [0, -70]], { label: { text: 'Não', fontSize: 16 } });
caixa('ag_desistiu', col(7), 90, W, 80, 'fim', 'Nada agendado\n(encerra)');
erro('ag_e1', meio(1), 340, 180);
erro('ag_e4', meio(4), 340, 180);
erro('ag_e8', meio(8), 340, 180, 'ocupado / erro');

// Ramo 2: Minhas consultas (centro y = 800)
txt('ramo2', X0, 880, 'RAMO 2: MINHAS CONSULTAS (Action 2)', 22, '#1971c2');
ramo('mc', 800, [
    ['caixa', 'pergunta', 'Pede o CPF\n(regex)'],
    ['caixa', 'api', 'API\nconsultasDoPaciente'],
    ['losango', 'decisao', 'Tem\nconsulta?', 18, 'Sim'],
    ['caixa', 'pergunta', 'Lista as consultas\nquer cancelar?\n1 | 2 | 3 | Não', 16, '1, 2, 3'],
    ['losango', 'decisao', 'Confirma?', 18, 'Sim'],
    ['caixa', 'api', 'API\ncancelarConsulta'],
    ['caixa', 'sucesso', 'Cancelada:\nhorário volta\nà agenda', 16]
]);
// Desvios para baixo (resposta "Não")
seta('mc_nao2', meio(2), 860, [[0, 0], [0, 80]], { label: { text: 'Não', fontSize: 16 } });
caixa('mc_sem', col(2), 940, W, 80, 'fim', 'Sugere agendar\n(encerra)');
seta('mc_nao3', meio(3), 840, [[0, 0], [0, 100]], { label: { text: 'Não', fontSize: 16 } });
caixa('mc_so', col(3), 940, W, 80, 'fim', 'Só consultar\n(encerra)');
seta('mc_nao4', meio(4), 860, [[0, 0], [0, 80]], { label: { text: 'Não', fontSize: 16 } });
caixa('mc_mantem', col(4), 940, W, 80, 'fim', 'Mantém consulta\n(encerra)');
erro('mc_e1', meio(1), 760, -160);
erro('mc_e5', meio(5), 760, -160);

// Legenda
const LX = 2440;
caixa('legenda', LX, 700, fimX - LX, 480, 'moldura');
txt('legenda_t', LX + 30, 720, 'COMO LER', 22);
[
    ['inicio', 'Início: boas-vindas e menu'],
    ['pergunta', 'Pergunta ao paciente (botões ou texto)'],
    ['api', 'Chamada à API da clínica (custom extension)'],
    ['decisao', 'Decisão: condição no step do Watson'],
    ['sucesso', 'Fim com sucesso'],
    ['fim', 'Fim sem ação (desistiu ou nada a fazer)'],
    ['espera', 'Lista de espera'],
    ['humano', 'Atendente humano']
].forEach(([cor, texto], i) => {
    const y = 770 + i * 38;
    caixa(`leg_${cor}`, LX + 30, y, 50, 28, cor);
    txt(`leg_${cor}_t`, LX + 100, y + 2, texto);
});
seta('leg_seta', LX + 30, 1088, [[0, 0], [50, 0]]);
txt('leg_seta_t', LX + 100, 1076, 'Caminho normal (resposta no rótulo)');
seta('leg_erro', LX + 30, 1126, [[0, 0], [50, 0]], { ...vermelha, strokeStyle: 'dashed' });
txt('leg_erro_t', LX + 100, 1114, 'Erro de API: sempre vai para humano');

// Regras de negócio
caixa('regras', LX, 1220, fimX - LX, 260, 'moldura');
txt('regras_t', LX + 30, 1240, 'REGRAS DO FLUXO', 22);
txt('regras_l', LX + 30, 1285, [
    '• Uma pergunta por vez; convênio antes do horário',
    '• Só mostra horários reais da agenda',
    '• Confirma antes de agendar ou cancelar',
    '• Protocolo e orientações no fim',
    '• Não faz triagem clínica: emergência, ligue 192',
    '• Remarcar = cancelar + agendar de novo'
].join('\n'));

// Formato de arquivo do Excalidraw: rótulo vira texto preso ao container.
let seed = 1;
const base = e => ({
    angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 2,
    strokeStyle: 'solid', roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null,
    seed: seed++, version: 1, versionNonce: seed * 7919, isDeleted: false, boundElements: [], updated: 1,
    link: null, locked: false, ...e
});
const medir = (t, fs) => {
    const linhas = t.split('\n');
    return { width: Math.max(...linhas.map(s => s.length)) * fs * 0.55, height: linhas.length * fs * 1.25 };
};
const texto = (id, t, fs, x, y, extra = {}) => base({
    id, type: 'text', x, y, ...medir(t, fs), text: t, originalText: t, fontSize: fs, fontFamily: 6,
    textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.25, containerId: null, autoResize: true, ...extra
});

const saida = [];
for (const e of els) {
    const { label, ...resto } = e;
    if (e.type === 'text') {
        saida.push(texto(e.id, e.text, e.fontSize, e.x, e.y, { textAlign: 'left', verticalAlign: 'top', strokeColor: e.strokeColor }));
        continue;
    }
    let el;
    if (e.type === 'arrow') {
        const xs = e.points.map(p => p[0]), ys = e.points.map(p => p[1]);
        el = base({
            ...resto, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys),
            roundness: null, startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: 'arrow', lastCommittedPoint: null
        });
    } else {
        el = base({ ...resto, roundness: e.type === 'rectangle' ? { type: 3 } : e.type === 'diamond' ? { type: 2 } : null });
    }
    saida.push(el);
    if (label) {
        const [a, b] = e.points ? [e.points[0], e.points.at(-1)] : [];
        const cx = e.points ? e.x + (a[0] + b[0]) / 2 : e.x + e.width / 2;
        const cy = e.points ? e.y + (a[1] + b[1]) / 2 : e.y + e.height / 2;
        const m = medir(label.text, label.fontSize);
        const t = texto(e.id + '_t', label.text, label.fontSize, cx - m.width / 2, cy - m.height / 2, { containerId: e.id });
        el.boundElements = [{ type: 'text', id: t.id }];
        saida.push(t);
    }
}

const arquivo = new URL('./fluxograma.excalidraw', import.meta.url);
writeFileSync(arquivo, JSON.stringify({
    type: 'excalidraw', version: 2, source: 'https://excalidraw.com', elements: saida,
    appState: { viewBackgroundColor: '#ffffff', gridSize: null }, files: {}
}, null, 1));
console.log(saida.length, 'elementos em', arquivo.pathname);
