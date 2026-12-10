const express = require('express');
const router = express.Router();
const db = require('../db');

const PERMISSOES_POR_PERFIL = {
    gerente: {
        'clientes.html': 1,
        'coletor.html': 1,
        'farmaceuticos.html': 1,
        'gerentes.html': 1,
        'medicamentos.html': 1,
        'pedidos.html': 1,
        'produtos.html': 1,
        'vendas.html': 0
    },
    farmaceutico: {
        'clientes.html': 1,
        'coletor.html': 0,
        'farmaceuticos.html': 0,
        'gerentes.html': 0,
        'medicamentos.html': 1,
        'pedidos.html': 0,
        'produtos.html': 1,
        'vendas.html': 1
    },
    coletor: {
        'clientes.html': 0,
        'coletor.html': 0,
        'farmaceuticos.html': 0,
        'gerentes.html': 0,
        'medicamentos.html': 1,
        'pedidos.html': 1,
        'produtos.html': 1,
        'vendas.html': 0
    }
};

function somenteDigitos(valor) {
    return valor ? String(valor).replace(/\D/g, '') : '';
}

function buscarFuncionarioPorCpf(cpfDigitos) {
    const gerente = db.prepare(`
        SELECT Codigo AS codigo, Nome AS nome, Cpf AS cpf, Senha AS senha, status
        FROM gerente
        WHERE status = 'ativo'
          AND replace(replace(replace(Cpf, '.', ''), '-', ''), ' ', '') = ?
    `).get(cpfDigitos);

    if (gerente) {
        return {
            codigo: gerente.codigo,
            nome: gerente.nome,
            cpf: gerente.cpf,
            senha: gerente.senha,
            perfil: 'gerente',
            cargoLabel: 'Gerente'
        };
    }

    const farmaceutico = db.prepare(`
        SELECT codigo, nome_completo AS nome, cpf, senha, status
        FROM farmaceuticos
        WHERE status = 'ativo'
          AND replace(replace(replace(cpf, '.', ''), '-', ''), ' ', '') = ?
    `).get(cpfDigitos);

    if (farmaceutico) {
        return {
            codigo: farmaceutico.codigo,
            nome: farmaceutico.nome,
            cpf: farmaceutico.cpf,
            senha: farmaceutico.senha,
            perfil: 'farmaceutico',
            cargoLabel: 'Farmacêutico'
        };
    }

    const coletor = db.prepare(`
        SELECT codigo, nome_completo AS nome, cpf, senha, status
        FROM coletores
        WHERE status = 'ativo'
          AND replace(replace(replace(cpf, '.', ''), '-', ''), ' ', '') = ?
    `).get(cpfDigitos);

    if (coletor) {
        return {
            codigo: coletor.codigo,
            nome: coletor.nome,
            cpf: coletor.cpf,
            senha: coletor.senha,
            perfil: 'coletor',
            cargoLabel: 'Coletor'
        };
    }

    return null;
}

// POST /auth/login
router.post('/login', (req, res) => {
    const { cpf, Cpf, senha, Senha } = req.body || {};
    const cpfLimpo = somenteDigitos(cpf || Cpf);
    const senhaInformada = senha !== undefined ? String(senha) : (Senha !== undefined ? String(Senha) : '');

    if (!cpfLimpo || !senhaInformada.trim()) {
        return res.status(400).json({ erro: "Informe o CPF e a senha para entrar." });
    }

    if (cpfLimpo.length !== 11) {
        return res.status(400).json({ erro: "O CPF deve conter 11 dígitos." });
    }

    try {
        const funcionario = buscarFuncionarioPorCpf(cpfLimpo);

        if (!funcionario || funcionario.senha !== senhaInformada.trim()) {
            return res.status(401).json({ erro: "CPF ou senha inválidos, ou funcionário inativo." });
        }

        const permissoes = PERMISSOES_POR_PERFIL[funcionario.perfil] || {};

        return res.status(200).json({
            message: `Bem-vindo, ${funcionario.nome}!`,
            usuario: {
                codigo: funcionario.codigo,
                nome: funcionario.nome,
                cpf: funcionario.cpf,
                perfil: funcionario.perfil,
                cargoLabel: funcionario.cargoLabel,
                permissoes
            }
        });
    } catch (error) {
        console.error("Erro ao autenticar funcionário:", error);
        return res.status(500).json({ erro: "Erro interno no servidor ao realizar o login." });
    }
});

module.exports = router;