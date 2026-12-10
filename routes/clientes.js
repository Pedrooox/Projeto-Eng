const express = require('express');
const router = express.Router();
const db = require('../db');

const REGEX_SOMENTE_LETRAS = /^[\p{L}\s]+$/u;
const REGEX_DIGITOS_IGUAIS = /^(\d)\1+$/;

function validarCliente({ cpf, nome, email, telefone, exigirCpf = true }) {
    const cpfLimpo = cpf !== undefined && cpf !== null ? String(cpf).replace(/\D/g, '') : '';
    const nomeLimpo = nome !== undefined && nome !== null ? String(nome).trim().replace(/\s+/g, ' ') : '';
    const emailLimpo = email !== undefined && email !== null ? String(email).trim() : '';
    const teleLimpo = telefone !== undefined && telefone !== null ? String(telefone).replace(/\D/g, '') : '';

    if (exigirCpf) {
        if (!cpfLimpo) {
            return { erro: "O campo CPF é obrigatório." };
        }
        if (cpfLimpo.length !== 11 || REGEX_DIGITOS_IGUAIS.test(cpfLimpo)) {
            return { erro: "O CPF deve conter exatamente 11 dígitos numéricos válidos." };
        }
    }

    if (!nomeLimpo) {
        return { erro: "O campo Nome é obrigatório." };
    }
    if (!REGEX_SOMENTE_LETRAS.test(nomeLimpo)) {
        return { erro: "O campo Nome deve conter somente letras." };
    }

    if (!emailLimpo) {
        return { erro: "O campo E-mail é obrigatório." };
    }

    if (!teleLimpo || teleLimpo.length !== 11) {
        return { erro: "O campo Telefone deve conter exatamente 11 dígitos (DDD + número)." };
    }

    return {
        cpfLimpo,
        nomeLimpo,
        emailLimpo,
        teleLimpo
    };
}

// POST - Cadastrar cliente
router.post("/", (req, res) => {
    const { Cpf, Nome, Email, Telefone } = req.body || {};
    const validacao = validarCliente({
        cpf: Cpf,
        nome: Nome,
        email: Email,
        telefone: Telefone,
        exigirCpf: true
    });

    if (validacao.erro) {
        return res.status(400).json({ erro: validacao.erro });
    }

    const { cpfLimpo, nomeLimpo, emailLimpo, teleLimpo } = validacao;

    try {
        const stmt = db.prepare(`
            INSERT INTO cliente (Cpf, Nome, Email, Telefone, data_cadastro)
            VALUES (?, ?, ?, ?, datetime('now', '-3 hours'))
        `);

        const result = stmt.run(cpfLimpo, nomeLimpo, emailLimpo, teleLimpo);

        return res.status(201).json({
            message: "Cliente cadastrado com sucesso!",
            cliente: {
                codigo: result.lastInsertRowid,
                cpf: cpfLimpo,
                nome: nomeLimpo,
                email: emailLimpo,
                telefone: teleLimpo,
                status: "ativo"
            }
        });
    } catch (error) {
        if (error.message && error.message.includes("UNIQUE constraint failed")) {
            return res.status(409).json({
                erro: "Este CPF já está cadastrado para outro cliente."
            });
        }

        console.error("Erro ao inserir cliente:", error);
        return res.status(500).json({ erro: "Erro interno no servidor." });
    }
});

// PUT - Atualizar cliente ativo
router.put("/:codigo", (req, res) => {
    const { codigo } = req.params;
    const { Nome, Email, Telefone } = req.body || {};
    const validacao = validarCliente({
        nome: Nome,
        email: Email,
        telefone: Telefone,
        exigirCpf: false
    });

    if (validacao.erro) {
        return res.status(400).json({ erro: validacao.erro });
    }

    const { nomeLimpo, emailLimpo, teleLimpo } = validacao;

    try {
        const stmt = db.prepare(`
            UPDATE cliente
            SET Nome = ?, Email = ?, Telefone = ?
            WHERE Codigo = ? AND status = 'ativo'
        `);

        const info = stmt.run(nomeLimpo, emailLimpo, teleLimpo, codigo);

        if (info.changes === 0) {
            return res.status(404).json({
                erro: "Cliente não encontrado ou inativo."
            });
        }

        return res.status(200).json({
            message: "Cadastro de Cliente alterado com sucesso!",
            cliente: {
                codigo: Number(codigo),
                nome: nomeLimpo,
                email: emailLimpo,
                telefone: teleLimpo
            }
        });
    } catch (error) {
        console.error("Erro ao atualizar cadastro do Cliente:", error);
        return res.status(500).json({ erro: "Erro interno ao atualizar o Cliente." });
    }
});

// DELETE - Exclusão lógica (altera status para 'inativo')
router.delete("/:codigo", (req, res) => {
    const { codigo } = req.params;

    try {
        const stmt = db.prepare(`
            UPDATE cliente 
            SET status = 'inativo' 
            WHERE Codigo = ? AND status = 'ativo'
        `);
        const info = stmt.run(codigo);

        if (info.changes === 0) {
            return res.status(404).json({ erro: "Cliente não encontrado ou já está inativo." });
        }

        return res.status(200).json({ message: "Cliente inativado com sucesso!" });
    } catch (error) {
        console.error("Erro ao inativar o cliente:", error);
        return res.status(500).json({ erro: "Erro interno ao inativar o cadastro do cliente." });
    }
});

// GET - Listar apenas clientes ativos
router.get("/", (req, res) => {
    try {
        const stmt = db.prepare(`
            SELECT 
                Codigo as codigo, 
                Cpf as cpf, 
                Nome as nome, 
                Email as email, 
                Telefone as telefone,
                status,
                data_cadastro
            FROM cliente
            WHERE status = 'ativo'
        `);
        const clientes = stmt.all();

        return res.status(200).json(clientes);
    } catch (error) {
        console.error("Erro ao buscar clientes:", error);
        return res.status(500).json({ erro: "Erro interno ao buscar lista de clientes." });
    }
});
router._helpers = {
    validarCliente
};

module.exports = router;