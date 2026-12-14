# Clínica Vida: bot de agendamento de consultas no watsonx Orchestrate

Assistente virtual de uma clínica fictícia que agenda, consulta e cancela consultas.
O bot foi construído com **Actions** no watsonx Orchestrate (AI assistant builder) e conversa com uma
**API própria em Node.js** por meio de uma **custom extension** (OpenAPI).

Clínica, médicos, convênios e pacientes são fictícios.

## Demonstração

[![Vídeo de demonstração](https://img.youtube.com/vi/jJtJXKgoB5I/maxresdefault.jpg)](https://www.youtube.com/watch?v=jJtJXKgoB5I)

Vídeo de 3 minutos com os cinco cenários: paciente cadastrada, primeira consulta, sem horário no convênio, sistema fora do ar e cancelamento.

![Fluxograma do bot](docs/fluxograma.png)

## O que o bot faz

- **Agendar consulta**: identifica o paciente pelo CPF, cadastra quem vem pela primeira vez, pergunta a especialidade,
  mostra os horários livres do convênio do paciente, confirma e devolve o protocolo com as orientações.
- **Minhas consultas**: lista as consultas do paciente e cancela a escolhida, com confirmação.
- **Atendente humano**: disponível no menu, quando o paciente pede, depois de 3 mensagens não entendidas
  e sempre que a API falha.
- Sem horário para o convênio: oferece lista de espera.
- Não faz triagem clínica: em emergência, orienta a ligar para o 192.

## Arquitetura

```
Paciente ──► watsonx Orchestrate (Actions) ──► custom extension (OpenAPI) ──► API Node.js
                 intents, entidades,               x-api-key                  agenda em memória
                 steps e condições
```

| Pasta | Conteúdo |
|---|---|
| `api/` | API da agenda (`server.js`), dados fictícios (`dados.js`), especificação OpenAPI e testes |
| `watson/` | Gerador das Actions (`gerar-actions.mjs`) e o JSON pronto para importar |
| `docs/` | Fluxograma (Excalidraw e PNG) e o script que o gera |

As Actions são geradas por script em vez de montadas só na interface: o fluxo fica versionado, revisável em diff
e reproduzível em outra instância.

## Como rodar

Requisitos: Node.js 22.9 ou superior. Sem dependências externas.

```bash
cp .env.example .env      # defina API_KEY
npm start                 # API em http://localhost:3001
npm test                  # testes da API
```

O Watson precisa de uma URL pública. Para testes, um túnel resolve:

```bash
cloudflared tunnel --url http://localhost:3001
```

## Configurando no watsonx Orchestrate

1. Em `api/openapi.json`, troque `servers.url` pela URL pública da API.
2. **Integrations > Build custom extension**: importe o `openapi.json` e adicione a extensão ao assistente.
   Em Authentication, escolha **API key auth** com o mesmo valor de `API_KEY`.
3. A extensão recebe um `catalog_item_id` e cada operação um `spec_hash_id`. Copie esses valores para
   `CATALOGO` e `OPS` em `watson/gerar-actions.mjs` (eles aparecem em
   `/mfe_assistants/rest/v2/assistants/{assistant}/catalog/integrations/{catalog_item_id}`).
4. `npm run actions` gera `watson/clinica-vida-actions.json`.
5. **Actions > Global settings > Upload/Download**: faça o upload do JSON e teste no Preview.

Sempre que o OpenAPI mudar (inclusive a URL), use **Replace** na extensão, informe a chave de novo e repita os passos 3 a 5.

## API

Todas as rotas, menos `/health`, exigem o header `x-api-key`.

| Método | Rota | Uso no bot |
|---|---|---|
| GET | `/pacientes/{cpf}` | Identifica o paciente. Não encontrado responde `200` com `encontrado: false` |
| GET | `/horarios?especialidade=&convenio=&cpf=` | Até 4 horários livres. Sem convênio, usa o do cadastro do CPF |
| POST | `/agendamentos` | Agenda por `opcao` (1 a 4) + `ids` devolvidos em `/horarios` |
| GET | `/pacientes/{cpf}/agendamentos` | Consultas do paciente, já numeradas |
| POST | `/cancelamentos` | Cancela pela `opcao` da lista do paciente |

O contrato foi desenhado para o bot não precisar de lógica: a API aceita o texto do botão
("Cardiologia", "Saúde Mais"), CPF com ou sem pontuação, e devolve listas prontas para exibir (`lista`) junto com
os identificadores (`ids`).

### Pacientes de teste

| CPF | Paciente | Cenário |
|---|---|---|
| 123.456.789-09 | Ana Souza, Saúde Mais | já tem uma consulta marcada |
| 987.654.321-00 | Bruno Lima, Particular | cadastrado, sem consultas |
| 111.222.333-44 | Carla Dias, Vida Plena | Dermatologia não atende o convênio: caminho "sem horário" |
| 000.000.000-00 | - | a API responde `500`: caminho de erro |
| qualquer outro | - | primeira consulta: o bot pede nome e convênio |

## Decisões de design

| Decisão | Motivo |
|---|---|
| Paciente não encontrado responde `200` | Primeira consulta é caso de negócio, não erro. Só falha real (`500`) leva ao atendente. |
| Confirmação antes de agendar e cancelar | Ação com efeito no mundo real só com "sim" explícito. Evita agendamento errado e falta. |
| Convênio antes do horário | Só aparecem horários que o paciente pode de fato usar. |
| Horário ocupado no meio da conversa | A API responde `409` e o bot encaminha em vez de quebrar. |
| Uma pergunta por vez, com botões | Menos erro de digitação e validação simples (entidades e regex). |
| Sem triagem clínica | Sintoma não é coletado (dado sensível na LGPD); emergência vai para o 192. |
| CPF mascarado no log da API | O log serve para diagnóstico sem expor dado pessoal. |
| Remarcar = cancelar + agendar | É o que a maioria das clínicas faz no canal digital; mantém o fluxo simples. |

## Limitações e próximos passos

- A agenda fica em memória: reiniciar a API zera os agendamentos. Em produção, banco de dados e integração com o
  sistema de agenda da clínica.
- Autenticação por API key fixa. Em produção: chave guardada em cofre de segredos, rotação, HTTPS e rate limit.
- Lembrete 24h antes: job na agenda disparando template aprovado no WhatsApp, com a resposta caindo em "Minhas consultas".
- Mascarar o CPF também no histórico do Watson com um pre-message webhook.
