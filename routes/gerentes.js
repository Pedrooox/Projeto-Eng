const express = require('express');
const router = express.Router();
const db = require('../db');

const DDD_VALIDOS = new Set([
    '11','12','13','14','15','16','17','18','19',
    '21','22','24','27','28',
    '31','32','33','34','35','37','38',
    '41','42','43','44','45','46','47','48','49',
    '51','53','54','55',
    '61','62','63','64','65','66','67','68','69',
    '71','73','74','75','77','79',
    '81','82','83','84','85','86','87','88','89',
    '91','92','93','94','95','96','97','98','99'
]);

function validarNome(nome) {
    if (typeof nome !== 'string') return false;
    const limpo = nome.trim().replace(/\s+/g, ' ');
    if (limpo.length < 2) return false;
    return /^[A-Za-zÀ-ÖØ-öø-ÿ]+(?:\s[A-Za-zÀ-ÖØ-öø-ÿ]+)*$/.test(limpo);
}

function validarCPF(cpf) {
    const digitos = String(cpf || '').replace(/\D/g, '');
    if (digitos.length !== 11) return false;
    if (/^(\d)\1{10}$/.test(digitos)) return false;

    let soma = 0;
    for (let i = 0; i < 9; i++) {
        soma += Number(digitos[i]) * (10 - i);
    }
    let resto = (soma * 10) % 11;
    if (resto === 10) resto = 0;
    if (resto !== Number(digitos[9])) return false;

    soma = 0;
    for (let i = 0; i < 10; i++) {
        soma += Number(digitos[i]) * (11 - i);
    }
    resto = (soma * 10) % 11;
    if (resto === 10) resto = 0;
    return resto === Number(digitos[10]);
}

function validarTelefoneCelular(telefone) {
    const digitos = String(telefone || '').replace(/\D/g, '');
    if (digitos.length !== 11) return false;

    const ddd = digitos.slice(0, 2);
    const nonoDigito = digitos[2];
    if (!DDD_VALIDOS.has(ddd)) return false;
    if (nonoDigito !== '9') return false;
    if (/^(\d)\1{10}$/.test(digitos)) return false;

    return true;
}

function validarDadosGerente({ cpf, nome, telefone, senha }, exigirCpf = true) {
    if (exigirCpf && !validarCPF(cpf)) {
        return "CPF inválido. Informe um CPF válido com 11 dígitos.";
    }
    if (!validarNome(nome)) {
        return "Nome inválido. Use apenas letras e espaços (sem números ou símbolos).";
    }
    if (!validarTelefoneCelular(telefone)) {
        return "Telefone inválido. Informe 11 dígitos no padrão DDD + 9 + número (ex: 44999998888).";
    }
    if (!senha || String(senha).trim().length < 4) {
        return "Senha obrigatória (mínimo de 4 caracteres).";
    }
    return null;
}

// POST - Cadastrar gerente
router.post("/", (req, res) => {
    const { Cpf, Nome, Email, Telefone, Senha } = req.body;

    const cpfLimpo = Cpf ? String(Cpf).replace(/\D/g, '') : '';
    const nomeLimpo = Nome ? String(Nome).trim().replace(/\s+/g, ' ') : '';
    const teleLimpo = Telefone ? String(Telefone).replace(/\D/g, '') : '';
    const senhaLimpa = Senha ? String(Senha).trim() : '';

    const erroValidacao = validarDadosGerente({
        cpf: cpfLimpo,
        nome: nomeLimpo,
        telefone: teleLimpo,
        senha: senhaLimpa
    }, true);

    if (erroValidacao) {
        return res.status(400).json({ erro: erroValidacao });
    }

    try {
        const stmt = db.prepare(`
            INSERT INTO gerente (Cpf, Nome, Email, Telefone, Senha, data_cadastro)
            VALUES (?, ?, ?, ?, ?, datetime('now', '-3 hours'))
        `);

        const result = stmt.run(
            cpfLimpo,
            nomeLimpo,
            Email && Email.trim() ? Email.trim() : null,
            teleLimpo,
            senhaLimpa
        );

        return res.status(201).json({
            message: "Gerente cadastrado com sucesso!",
            gerente: {
                codigo: result.lastInsertRowid,
                cpf: cpfLimpo,
                nome: nomeLimpo,
                email: Email && Email.trim() ? Email.trim() : null,
                telefone: teleLimpo,
                status: "ativo"
            }
        });
    } catch (error) {
        if (error.message.includes("UNIQUE constraint failed")) {
            return res.status(409).json({ erro: "Este CPF já está cadastrado para outro gerente." });
        }

        console.error("Erro ao inserir gerente:", error);
        return res.status(500).json({ erro: "Erro interno no servidor." });
    }
});

// GET - Listar apenas gerentes ativos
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
            FROM gerente
            WHERE status = 'ativo'
        `);
        const gerentes = stmt.all();

        return res.status(200).json(gerentes);
    } catch (error) {
        console.error("Erro ao buscar gerentes:", error);
        return res.status(500).json({ erro: "Erro interno ao buscar lista de gerentes." });
    }
});

// PUT - Atualizar gerente ativo
router.put("/:codigo", (req, res) => {
    const { codigo } = req.params;
    const { Nome, Email, Telefone, Senha } = req.body;

    const nomeLimpo = Nome ? String(Nome).trim().replace(/\s+/g, ' ') : '';
    const teleLimpo = Telefone ? String(Telefone).replace(/\D/g, '') : '';
    const senhaLimpa = Senha ? String(Senha).trim() : '';

    const erroValidacao = validarDadosGerente({
        nome: nomeLimpo,
        telefone: teleLimpo,
        senha: senhaLimpa
    }, false);

    if (erroValidacao) {
        return res.status(400).json({ erro: erroValidacao });
    }

    try {
        const stmt = db.prepare(`
            UPDATE gerente
            SET Nome = ?, Email = ?, Telefone = ?, Senha = ?
            WHERE Codigo = ? AND status = 'ativo'
        `);

        const info = stmt.run(
            nomeLimpo,
            Email && Email.trim() ? Email.trim() : null,
            teleLimpo,
            senhaLimpa,
            codigo
        );

        if (info.changes === 0) {
            return res.status(404).json({
                erro: "Gerente não encontrado ou inativo."
            });
        }

        return res.status(200).json({
            message: "Cadastro de Gerente alterado com sucesso",
            gerente: {
                codigo: Number(codigo),
                nome: nomeLimpo,
                email: Email && Email.trim() ? Email.trim() : null,
                telefone: teleLimpo
            }
        });
    } catch (error) {
        console.error("Erro ao atualizar cadastro do Gerente:", error);
        return res.status(500).json({ erro: "Erro interno ao atualizar o Gerente." });
    }
});

// DELETE - Exclusão lógica (altera status para 'inativo')
router.delete("/:codigo", (req, res) => {
    const { codigo } = req.params;

    try {
        const stmt = db.prepare(`
            UPDATE gerente 
            SET status = 'inativo' 
            WHERE Codigo = ? AND status = 'ativo'
        `);
        const info = stmt.run(codigo);

        if (info.changes === 0) {
            return res.status(404).json({ erro: "Gerente não encontrado ou já está inativo." });
        }

        return res.status(200).json({ message: "Gerente inativado com sucesso!" });
    } catch (error) {
        console.error("Erro ao inativar o gerente:", error);
        return res.status(500).json({ erro: "Erro interno ao inativar o cadastro do gerente." });
    }
});

module.exports = router;