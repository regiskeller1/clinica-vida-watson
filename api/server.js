// API de agenda da Clínica Vida (dados fictícios), consumida pelo watsonx Orchestrate
// como custom extension nas Actions. Sem dependências.
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { convenios, especialidades, medicos, pacientes, CPF_FALHA } from './dados.js';

const PORTA = Number(process.env.PORT || 3001);
const API_KEY = process.env.API_KEY;
if (!API_KEY) {
    console.error('Defina a variável API_KEY (veja .env.example).');
    process.exit(1);
}
const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MAX_HORARIOS = 4;

const agendamentos = new Map(); // protocolo -> { cpf, nome, especialidade, convenio, horario }
const ocupados = new Set(); // ids de horário já reservados

function responder(res, status, corpo) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(corpo));
}

function chaveValida(recebida) {
    const a = Buffer.from(String(recebida || ''));
    const b = Buffer.from(API_KEY);
    return a.length === b.length && timingSafeEqual(a, b);
}

// CPF não vai para o log (LGPD).
function mascarar(url) {
    return url.replace(/d{3}.?d{3}.?d{3}-?d{2}/g, '***');
}

async function lerCorpo(req) {
    let bruto = '';
    for await (const parte of req) bruto += parte;
    if (!bruto) return {};
    try { return JSON.parse(bruto); } catch { return null; }
}

// Data de hoje em Brasília (UTC-3, sem horário de verão desde 2019).
function hojeBrasilia() {
    const agora = new Date(Date.now() - 3 * 3600 * 1000);
    return new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate()));
}

// Agenda dos próximos 14 dias, a partir de amanhã. O id do horário carrega médico, dia e hora.
function gerarAgenda() {
    const hoje = hojeBrasilia();
    const horarios = [];
    for (let d = 1; d <= 14; d++) {
        const dia = new Date(hoje.getTime() + d * 86400 * 1000);
        const iso = dia.toISOString().slice(0, 10);
        const ddmm = iso.slice(8, 10) + '/' + iso.slice(5, 7);
        medicos.forEach((m, i) => {
            if (!m.dias.includes(dia.getUTCDay())) return;
            for (const hora of m.horas) {
                horarios.push({
                    id: `${i}-${iso.replaceAll('-', '')}-${hora.replace(':', '')}`,
                    medico: m.nome,
                    especialidade: m.especialidade,
                    convenios: m.convenios,
                    data: iso,
                    hora,
                    descricao: `${DIAS_SEMANA[dia.getUTCDay()]} ${ddmm} às ${hora} com ${m.nome}`
                });
            }
        });
    }
    return horarios.sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
}

function semConvenios({ convenios: _, ...h }) {
    return h;
}

// O bot manda o texto do botão ("Cardiologia", "Saúde Mais"): vira o código ("cardiologia", "saude-mais").
function codigo(texto) {
    return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, '-');
}

// Convênio vazio ou desconhecido (o bot pode mandar "null" quando o paciente já tem cadastro): vale o do cadastro.
function convenioDe(texto, cpf) {
    const c = codigo(texto);
    return convenios[c] ? c : pacientes[cpf]?.convenio;
}

// CPF pode vir digitado com pontos e traço.
function soNumeros(texto) {
    return String(texto || '').replace(/\D/g, '');
}

function horariosLivres(especialidade, convenio) {
    return gerarAgenda()
        .filter(h => h.especialidade === especialidade && h.convenios.includes(convenio) && !ocupados.has(h.id))
        .slice(0, MAX_HORARIOS)
        .map(semConvenios);
}

// Lista numerada para o bot mostrar como texto e oferecer os botões 1, 2, 3...
function numerar(itens, campo) {
    return itens.map((x, i) => `${i + 1}) ${x[campo]}`).join('\n');
}

function novoProtocolo() {
    return 'AG' + Date.now().toString().slice(-6) + Math.floor(Math.random() * 10);
}

function agendar(corpo) {
    const cpf = soNumeros(corpo.cpf);
    const convenio = convenioDe(corpo.convenio, cpf) || codigo(corpo.convenio);
    // O bot pode mandar o id do horário ou a opção escolhida (1 a 4) junto com os ids da lista que ele mostrou.
    const horario_id = corpo.horario_id || String(corpo.ids || '').split(',')[Number(corpo.opcao) - 1];
    if (cpf.length !== 11 || !horario_id || !convenios[convenio]) return [400, { erro: 'Informe cpf, convenio e horario_id (ou opcao + ids)' }];
    if (cpf === CPF_FALHA) return [500, { erro: 'Sistema de agenda indisponível' }];
    const nome = pacientes[cpf]?.nome || corpo.nome;
    if (!nome) return [400, { erro: 'Paciente sem cadastro: informe o nome' }];
    const horario = gerarAgenda().find(h => h.id === horario_id);
    if (!horario) return [404, { erro: 'Horário não encontrado' }];
    if (!horario.convenios.includes(convenio)) return [422, { erro: 'Convênio não aceito por este médico' }];
    if (ocupados.has(horario_id)) return [409, { erro: 'Horário acabou de ser ocupado' }];
    if (!pacientes[cpf]) pacientes[cpf] = { nome, convenio }; // primeira consulta: cadastro simples
    ocupados.add(horario_id);
    const protocolo = novoProtocolo();
    agendamentos.set(protocolo, { cpf, nome, especialidade: horario.especialidade, convenio, horario: semConvenios(horario) });
    return [201, {
        protocolo,
        nome,
        especialidade: especialidades[horario.especialidade],
        convenio: convenios[convenio],
        descricao: horario.descricao,
        orientacoes: 'Chegue 15 minutos antes, com documento com foto e carteirinha do convênio (se tiver).'
    }];
}

function consultasDoPaciente(cpf) {
    if (cpf === CPF_FALHA) return [500, { erro: 'Sistema de agenda indisponível' }];
    const lista = [...agendamentos.entries()]
        .filter(([, a]) => a.cpf === cpf)
        .map(([protocolo, a]) => ({
            protocolo,
            especialidade: especialidades[a.especialidade],
            descricao: a.horario.descricao,
            resumo: `${especialidades[a.especialidade]}: ${a.horario.descricao} (protocolo ${protocolo})`
        }));
    return [200, { total: lista.length, agendamentos: lista, lista: numerar(lista, 'resumo') }];
}

function cancelar(protocolo, corpo) {
    const cpf = soNumeros(corpo.cpf);
    // Sem protocolo na URL: o bot manda a opção (1, 2...) da lista de consultas do paciente.
    if (!protocolo) protocolo = [...agendamentos.keys()].filter(p => agendamentos.get(p).cpf === cpf)[Number(corpo.opcao) - 1];
    const a = agendamentos.get(protocolo);
    if (!a || a.cpf !== cpf) return [404, { erro: 'Agendamento não encontrado para este CPF' }];
    agendamentos.delete(protocolo);
    ocupados.delete(a.horario.id);
    return [200, { cancelado: true, protocolo, descricao: a.horario.descricao }];
}

const rotas = [
    ['GET', /^\/health$/, () => [200, { ok: true }], { publica: true }],
    // Paciente não encontrado é caso de negócio (primeira consulta), não erro: responde 200 com encontrado=false.
    ['GET', /^\/pacientes\/([^/]+)$/, (req, corpo, [bruto]) => {
        const cpf = soNumeros(decodeURIComponent(bruto));
        if (cpf.length !== 11) return [400, { erro: 'CPF deve ter 11 números' }];
        if (cpf === CPF_FALHA) return [500, { erro: 'Sistema de cadastro indisponível' }];
        const p = pacientes[cpf];
        if (!p) return [200, { encontrado: false }];
        return [200, { encontrado: true, nome: p.nome, primeiro_nome: p.nome.split(' ')[0], convenio: p.convenio, convenio_nome: convenios[p.convenio] }];
    }],
    ['GET', /^\/pacientes\/([^/]+)\/agendamentos$/, (req, corpo, [bruto]) => consultasDoPaciente(soNumeros(decodeURIComponent(bruto)))],
    ['GET', /^\/horarios$/, (req) => {
        const q = new URL(req.url, 'http://x').searchParams;
        const especialidade = codigo(q.get('especialidade'));
        // Sem convênio na chamada: usa o do cadastro do paciente (cpf) ou particular.
        const convenio = convenioDe(q.get('convenio'), soNumeros(q.get('cpf'))) || 'particular';
        if (!especialidades[especialidade]) return [400, { erro: 'Especialidade inválida', validas: Object.keys(especialidades) }];
        if (!convenios[convenio]) return [400, { erro: 'Convênio inválido', validos: Object.keys(convenios) }];
        const horarios = horariosLivres(especialidade, convenio);
        return [200, {
            total: horarios.length,
            especialidade: especialidades[especialidade],
            convenio: convenios[convenio],
            lista: numerar(horarios, 'descricao'),
            ids: horarios.map(h => h.id).join(','),
            horarios
        }];
    }],
    ['POST', /^\/agendamentos$/, (req, corpo) => agendar(corpo)],
    ['POST', /^\/agendamentos\/(AG\d+)\/cancelamento$/, (req, corpo, [protocolo]) => cancelar(protocolo, corpo)],
    ['POST', /^\/cancelamentos$/, (req, corpo) => cancelar(null, corpo)]
];

const servidor = http.createServer(async (req, res) => {
    const inicio = Date.now();
    const caminho = new URL(req.url, 'http://x').pathname;
    let status = 404;
    try {
        const rota = rotas.find(([m, re]) => m === req.method && re.test(caminho));
        if (!rota) {
            responder(res, 404, { erro: 'Rota não encontrada' });
        } else if (!rota[3]?.publica && !chaveValida(req.headers['x-api-key'])) {
            status = 401;
            responder(res, 401, { erro: 'Não autorizado: envie x-api-key' });
        } else {
            const corpo = await lerCorpo(req);
            if (corpo === null) {
                status = 400;
                responder(res, 400, { erro: 'JSON inválido' });
            } else {
                const [st, json] = rota[2](req, corpo, caminho.match(rota[1]).slice(1));
                status = st;
                responder(res, st, json);
            }
        }
    } catch (e) {
        status = 500;
        responder(res, 500, { erro: 'Erro interno' });
        console.error(e);
    }
    console.log(`${new Date().toISOString()} ${req.method} ${mascarar(req.url)} -> ${status} (${Date.now() - inicio} ms)`);
});

// Paciente de exemplo com uma consulta já marcada (fluxo de consultar e cancelar).
const primeiro = gerarAgenda().find(h => h.especialidade === 'clinico-geral');
agendar({ cpf: '12345678909', horario_id: primeiro.id, convenio: 'saude-mais' });

servidor.listen(PORTA, () => console.log(`API da Clínica Vida em http://localhost:${PORTA}`));
