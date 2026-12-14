import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const PORTA = 3199;
const CHAVE = 'chave-de-teste';
const BASE = `http://localhost:${PORTA}`;
let api;

before(async () => {
    api = spawn(process.execPath, ['api/server.js'], { env: { ...process.env, PORT: String(PORTA), API_KEY: CHAVE } });
    const [linha] = await once(api.stdout, 'data');
    assert.match(String(linha), /Clínica Vida/);
});

after(() => api.kill());

const chamar = async (caminho, { method = 'GET', corpo, chave = CHAVE } = {}) => {
    const res = await fetch(BASE + caminho, {
        method,
        headers: { 'content-type': 'application/json', ...(chave && { 'x-api-key': chave }) },
        body: corpo && JSON.stringify(corpo)
    });
    return { status: res.status, json: await res.json() };
};

test('recusa chamada sem a chave', async () => {
    assert.equal((await chamar('/pacientes/12345678909', { chave: null })).status, 401);
    assert.equal((await chamar('/pacientes/12345678909', { chave: 'errada' })).status, 401);
});

test('busca paciente com CPF com ou sem pontuação', async () => {
    const { json } = await chamar('/pacientes/123.456.789-09');
    assert.equal(json.encontrado, true);
    assert.equal(json.primeiro_nome, 'Ana');
    assert.deepEqual((await chamar('/pacientes/12345678909')).json, json);
});

test('paciente novo não é erro', async () => {
    const { status, json } = await chamar('/pacientes/52998224725');
    assert.equal(status, 200);
    assert.equal(json.encontrado, false);
});

test('CPF inválido devolve 400 e falha simulada devolve 500', async () => {
    assert.equal((await chamar('/pacientes/123')).status, 400);
    assert.equal((await chamar('/pacientes/00000000000')).status, 500);
});

test('horários usam o convênio do cadastro quando o bot não manda', async () => {
    const { json } = await chamar('/horarios?especialidade=Dermatologia&cpf=11122233344');
    assert.equal(json.convenio, 'Vida Plena');
    assert.equal(json.total, 0);
});

test('agenda, lista e cancela pela opção escolhida', async () => {
    const horarios = (await chamar('/horarios?especialidade=Pediatria&convenio=Saúde Mais')).json;
    assert.ok(horarios.total > 0);

    const agendado = await chamar('/agendamentos', { method: 'POST', corpo: { cpf: '987.654.321-00', convenio: 'Particular', opcao: '1', ids: horarios.ids } });
    assert.equal(agendado.status, 201);
    assert.match(agendado.json.protocolo, /^AG\d+$/);

    const repetido = await chamar('/agendamentos', { method: 'POST', corpo: { cpf: '12345678909', opcao: '1', ids: horarios.ids } });
    assert.equal(repetido.status, 409);

    const minhas = (await chamar('/pacientes/98765432100/agendamentos')).json;
    assert.equal(minhas.total, 1);

    const cancelado = await chamar('/cancelamentos', { method: 'POST', corpo: { cpf: '98765432100', opcao: '1' } });
    assert.equal(cancelado.json.protocolo, agendado.json.protocolo);
    assert.equal((await chamar('/pacientes/98765432100/agendamentos')).json.total, 0);
});

test('primeira consulta exige o nome', async () => {
    const horarios = (await chamar('/horarios?especialidade=Clínico geral&convenio=Particular')).json;
    const semNome = await chamar('/agendamentos', { method: 'POST', corpo: { cpf: '52998224725', convenio: 'Particular', opcao: '1', ids: horarios.ids } });
    assert.equal(semNome.status, 400);
});
