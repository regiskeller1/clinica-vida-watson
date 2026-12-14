// Dados 100% inventados: clínica, médicos, convênios e pacientes fictícios.
export const convenios = {
    'particular': 'Particular',
    'saude-mais': 'Saúde Mais',
    'vida-plena': 'Vida Plena'
};

export const especialidades = {
    'clinico-geral': 'Clínico geral',
    'cardiologia': 'Cardiologia',
    'dermatologia': 'Dermatologia',
    'pediatria': 'Pediatria',
    'ginecologia': 'Ginecologia'
};

// dias: 1 = segunda ... 5 = sexta. Dermatologia só atende particular (cobre o caminho "sem horário").
export const medicos = [
    { nome: 'Dr. Paulo Mendes', especialidade: 'clinico-geral', convenios: ['particular', 'saude-mais', 'vida-plena'], dias: [1, 3, 5], horas: ['08:00', '10:30', '15:00'] },
    { nome: 'Dra. Júlia Rocha', especialidade: 'clinico-geral', convenios: ['particular', 'saude-mais'], dias: [2, 4], horas: ['09:00', '14:30'] },
    { nome: 'Dra. Marina Alves', especialidade: 'cardiologia', convenios: ['particular', 'saude-mais'], dias: [2, 4], horas: ['08:30', '11:00', '16:00'] },
    { nome: 'Dr. Rafael Costa', especialidade: 'dermatologia', convenios: ['particular'], dias: [1, 5], horas: ['09:30', '13:30'] },
    { nome: 'Dra. Beatriz Nunes', especialidade: 'pediatria', convenios: ['particular', 'saude-mais', 'vida-plena'], dias: [1, 2, 3, 4, 5], horas: ['08:00', '14:00'] },
    { nome: 'Dra. Helena Prado', especialidade: 'ginecologia', convenios: ['particular', 'vida-plena'], dias: [3, 5], horas: ['10:00', '15:30'] }
];

export const pacientes = {
    '12345678909': { nome: 'Ana Souza', convenio: 'saude-mais' },
    '98765432100': { nome: 'Bruno Lima', convenio: 'particular' },
    '11122233344': { nome: 'Carla Dias', convenio: 'vida-plena' }
};

// CPF que simula o sistema da clínica fora do ar (HTTP 500), para testar o caminho de erro no bot.
export const CPF_FALHA = '00000000000';
