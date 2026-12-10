const express = require('express');
const router = express.Router();
const db = require('../db');

router.use(express.json());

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

function somenteDigitos(valor) {
    return valor ? String(valor).replace(/\D/g, '') : '';
}

function normalizarNome(valor) {
    return String(valor || '').trim().replace(/\s+/g, ' ');
}

function validarNome(nome) {
    const limpo = normalizarNome(nome);
    if (limpo.length < 2) return false;
    return /^[A-Za-zÀ-ÖØ-öø-ÿ]+(?:\s[A-Za-zÀ-ÖØ-öø-ÿ]+)*$/.test(limpo);
}

function validarCPF(cpf) {
    const digitos = somenteDigitos(cpf);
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

function validarTelefone(telefone) {
    const digitos = somenteDigitos(telefone);
    if (digitos.length !== 11) return false;

    const ddd = digitos.slice(0, 2);
    const nonoDigito = digitos[2];
    if (!DDD_VALIDOS.has(ddd)) return false;
    if (nonoDigito !== '9') return false;
    if (/^(\d)\1{10}$/.test(digitos)) return false;

    return true;
}

function calcularIdade(dataNascimentoStr) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dataNascimentoStr || '').trim());
    if (!match) return null;

    const ano = Number(match[1]);
    const mes = Number(match[2]);
    const dia = Number(match[3]);

    const dataNasc = new Date(Date.UTC(ano, mes - 1, dia));
    if (
        dataNasc.getUTCFullYear() !== ano ||
        dataNasc.getUTCMonth() !== mes - 1 ||
        dataNasc.getUTCDate() !== dia
    ) {
        return null;
    }

    const hoje = new Date();
    const hojeUtc = new Date(Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()));
    if (dataNasc > hojeUtc) return null;

    let idade = hojeUtc.getUTCFullYear() - ano;
    const mesAtual = hojeUtc.getUTCMonth() + 1;
    const diaAtual = hojeUtc.getUTCDate();
    if (mesAtual < mes || (mesAtual === mes && diaAtual < dia)) {
        idade--;
    }
    return idade;
}

function validarDadosFarmaceutico({ nome_completo, cpf, data_nascimento, crf, telefone, senha }, exigirSenha = true) {
    if (!nome_completo || !String(nome_completo).trim()) {
        return "O campo 'nome_completo' é obrigatório.";
    }
    if (!validarNome(nome_completo)) {
        return "O campo 'nome_completo' deve conter apenas letras e espaços (sem números ou símbolos).";
    }

    if (!cpf || !String(cpf).trim()) {
        return "O campo 'cpf' é obrigatório.";
    }
    if (!validarCPF(cpf)) {
        return "O campo 'cpf' deve ser um CPF válido com 11 dígitos.";
    }

    if (!data_nascimento || !String(data_nascimento).trim()) {
        return "O campo 'data_nascimento' é obrigatório.";
    }
    const idade = calcularIdade(data_nascimento);
    if (idade === null) {
        return "Data de nascimento inválida.";
    }
    if (idade < 18) {
        return "É necessário ter pelo menos 18 anos para ser cadastrado como farmacêutico.";
    }

    if (!crf || !String(crf).trim()) {
        return "O campo 'crf' (Registro CRF) é obrigatório.";
    }

    if (!telefone || !String(telefone).trim()) {
        return "O campo 'telefone' é obrigatório.";
    }
    if (!validarTelefone(telefone)) {
        return "O campo 'telefone' deve conter 11 dígitos no padrão com DDD (ex: 44999998888).";
    }

    const senhaTrimmed = senha ? String(senha).trim() : '';
    if (exigirSenha && !senhaTrimmed) {
        return "O campo 'senha' é obrigatório.";
    }
    if (senhaTrimmed && senhaTrimmed.length < 4) {
        return "O campo 'senha' deve ter pelo menos 4 caracteres.";
    }

    return null;
}

// Função auxiliar para gerar e-mail profissional no padrão: nome.sobrenome@farmacia.com
function gerarEmailProfissional(nomeCompleto) {
    if (!nomeCompleto) return null;
    const partes = nomeCompleto
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z\s]/g, '')
        .split(/\s+/)
        .filter(Boolean);

    if (partes.length === 0) return 'farmaceutico@farmacia.com';
    if (partes.length === 1) return `${partes[0]}@farmacia.com`;
    return `${partes[0]}.${partes[partes.length - 1]}@farmacia.com`;
}

// Rota POST: Cadastrar Farmacêutico
router.post(['/', '/farmaceutico'], (req, res) => {
    const { nome_completo, cpf, data_nascimento, crf, senha, email, telefone } = req.body;

    const erroValidacao = validarDadosFarmaceutico(
        { nome_completo, cpf, data_nascimento, crf, telefone, senha },
        true
    );
    if (erroValidacao) {
        return res.status(400).json({ erro: erroValidacao });
    }

    const nomeFormatado = normalizarNome(nome_completo);
    const cpfFormatado = somenteDigitos(cpf);
    const dataNascFormatada = String(data_nascimento).trim();
    const crfFormatado = String(crf).trim();
    const telefoneFormatado = somenteDigitos(telefone);
    const senhaFormatada = String(senha).trim();

    // Validação de CPF já existente
    const cpfExistente = db.prepare('SELECT codigo FROM farmaceuticos WHERE cpf = ?').get(cpfFormatado);
    if (cpfExistente) {
        return res.status(409).json({ erro: "CPF já cadastrado para outro farmacêutico." });
    }

    // Validação de CRF já existente
    const crfExistente = db.prepare('SELECT codigo FROM farmaceuticos WHERE crf = ?').get(crfFormatado);
    if (crfExistente) {
        return res.status(409).json({ erro: "Registro CRF já cadastrado para outro farmacêutico." });
    }

    // Gera o e-mail profissional se não for enviado manualmente
    let emailFinal = email && String(email).trim()
        ? String(email).trim().toLowerCase()
        : gerarEmailProfissional(nomeFormatado);

    if (emailFinal) {
        const emailExistente = db.prepare('SELECT codigo FROM farmaceuticos WHERE email = ?').get(emailFinal);
        if (emailExistente) {
            emailFinal = emailFinal.replace('@', `${Math.floor(100 + Math.random() * 900)}@`);
        }
    }

    try {
        const stmt = db.prepare(`
            INSERT INTO farmaceuticos (nome_completo, cpf, data_nascimento, crf, senha, email, telefone, status, data_cadastro)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'ativo', datetime('now', '-3 hours'))
        `);

        const info = stmt.run(
            nomeFormatado,
            cpfFormatado,
            dataNascFormatada,
            crfFormatado,
            senhaFormatada,
            emailFinal,
            telefoneFormatado
        );

        return res.status(201).json({
            message: "Farmacêutico cadastrado com sucesso!",
            farmaceutico: {
                codigo: info.lastInsertRowid,
                nome_completo: nomeFormatado,
                cpf: cpfFormatado,
                data_nascimento: dataNascFormatada,
                crf: crfFormatado,
                email: emailFinal,
                telefone: telefoneFormatado,
                status: 'ativo'
            }
        });
    } catch (error) {
        console.error("Erro ao cadastrar farmacêutico:", error);
        return res.status(500).json({ erro: "Erro interno no servidor ao tentar cadastrar o farmacêutico." });
    }
});

// Rota GET: Listar Farmacêuticos cadastrados
router.get(['/', '/farmaceutico'], (req, res) => {
    const { termo, status } = req.query;

    try {
        let query = 'SELECT codigo, nome_completo, cpf, data_nascimento, crf, email, telefone, status, motivo_exclusao, data_cadastro FROM farmaceuticos';
        const params = [];
        const conditions = [];

        if (status && status.toLowerCase() === 'todos') {
            // Sem filtro de status
        } else if (status) {
            conditions.push('status = ?');
            params.push(status.toLowerCase());
        } else {
            conditions.push("status = 'ativo'");
        }

        if (termo && termo.trim()) {
            conditions.push('(nome_completo LIKE ? OR cpf LIKE ? OR crf LIKE ? OR email LIKE ?)');
            const termoLike = `%${termo.trim()}%`;
            params.push(termoLike, termoLike, termoLike, termoLike);
        }

        if (conditions.length > 0) {
            query += ' WHERE ' + conditions.join(' AND ');
        }

        query += ' ORDER BY codigo DESC';

        const farmaceuticos = db.prepare(query).all(...params);
        return res.status(200).json(farmaceuticos);
    } catch (error) {
        console.error("Erro ao listar farmacêuticos:", error);
        return res.status(500).json({ erro: "Erro ao buscar a lista de farmacêuticos." });
    }
});

// Rota GET: Exibir informações gerais de um Farmacêutico específico
router.get(['/:codigo', '/farmaceutico/:codigo'], (req, res) => {
    const { codigo } = req.params;

    try {
        const farmaceutico = db.prepare(`
            SELECT codigo, nome_completo, cpf, data_nascimento, crf, email, telefone, status, motivo_exclusao, data_cadastro
            FROM farmaceuticos
            WHERE codigo = ?
        `).get(codigo);

        if (!farmaceutico) {
            return res.status(404).json({ erro: "Farmacêutico não encontrado." });
        }

        return res.status(200).json(farmaceutico);
    } catch (error) {
        console.error("Erro ao buscar dados do farmacêutico:", error);
        return res.status(500).json({ erro: "Erro interno ao buscar dados do farmacêutico." });
    }
});

// Rota PUT: Atualizar dados de um Farmacêutico
router.put(['/:codigo', '/farmaceutico/:codigo'], (req, res) => {
    const { codigo } = req.params;
    const { nome_completo, cpf, data_nascimento, crf, senha, email, telefone, status } = req.body;

    const erroValidacao = validarDadosFarmaceutico(
        { nome_completo, cpf, data_nascimento, crf, telefone, senha },
        false
    );
    if (erroValidacao) {
        return res.status(400).json({ erro: erroValidacao });
    }

    try {
        const existente = db.prepare('SELECT * FROM farmaceuticos WHERE codigo = ?').get(codigo);
        if (!existente) {
            return res.status(404).json({ erro: "Farmacêutico não encontrado." });
        }

        const nomeFormatado = normalizarNome(nome_completo);
        const cpfFormatado = somenteDigitos(cpf);
        const dataNascFormatada = String(data_nascimento).trim();
        const crfFormatado = String(crf).trim();
        const telefoneFormatado = somenteDigitos(telefone);

        const outroCpf = db.prepare('SELECT codigo FROM farmaceuticos WHERE cpf = ? AND codigo != ?').get(cpfFormatado, codigo);
        if (outroCpf) {
            return res.status(409).json({ erro: "CPF já cadastrado para outro farmacêutico." });
        }

        const outroCrf = db.prepare('SELECT codigo FROM farmaceuticos WHERE crf = ? AND codigo != ?').get(crfFormatado, codigo);
        if (outroCrf) {
            return res.status(409).json({ erro: "Registro CRF já cadastrado para outro farmacêutico." });
        }

        const senhaFinal = senha && String(senha).trim() ? String(senha).trim() : existente.senha;
        const emailFinal = email && String(email).trim() ? String(email).trim().toLowerCase() : existente.email;
        const statusFinal = status && String(status).trim() ? String(status).trim().toLowerCase() : existente.status;

        const stmt = db.prepare(`
            UPDATE farmaceuticos
            SET nome_completo = ?, cpf = ?, data_nascimento = ?, crf = ?, senha = ?, email = ?, telefone = ?, status = ?
            WHERE codigo = ?
        `);

        stmt.run(
            nomeFormatado,
            cpfFormatado,
            dataNascFormatada,
            crfFormatado,
            senhaFinal,
            emailFinal,
            telefoneFormatado,
            statusFinal,
            codigo
        );

        return res.status(200).json({
            message: "Dados do farmacêutico atualizados com sucesso!",
            farmaceutico: {
                codigo: Number(codigo),
                nome_completo: nomeFormatado,
                cpf: cpfFormatado,
                data_nascimento: dataNascFormatada,
                crf: crfFormatado,
                email: emailFinal,
                telefone: telefoneFormatado,
                status: statusFinal
            }
        });
    } catch (error) {
        console.error("Erro ao atualizar farmacêutico:", error);
        return res.status(500).json({ erro: "Erro interno ao atualizar farmacêutico." });
    }
});

// Rota DELETE: Remover Farmacêutico com Motivo Obrigatório
router.delete(['/:codigo', '/farmaceutico/:codigo'], (req, res) => {
    const { codigo } = req.params;
    const { motivo_exclusao, motivo } = req.body || {};
    const motivoFinal = motivo_exclusao || motivo || req.query.motivo;

    if (!motivoFinal || !String(motivoFinal).trim()) {
        return res.status(400).json({
            erro: "O motivo da exclusão é obrigatório para remover o farmacêutico."
        });
    }

    try {
        const farmaceutico = db.prepare('SELECT * FROM farmaceuticos WHERE codigo = ?').get(codigo);
        if (!farmaceutico) {
            return res.status(404).json({ erro: "Farmacêutico não encontrado." });
        }

        db.prepare(`
            UPDATE farmaceuticos
            SET status = 'inativo', motivo_exclusao = ?
            WHERE codigo = ?
        `).run(String(motivoFinal).trim(), codigo);

        return res.status(200).json({
            message: "Farmacêutico removido com sucesso!",
            codigo: Number(codigo),
            nome_completo: farmaceutico.nome_completo,
            crf: farmaceutico.crf,
            motivo_exclusao: String(motivoFinal).trim()
        });
    } catch (error) {
        console.error("Erro ao remover farmacêutico:", error);
        return res.status(500).json({ erro: "Erro interno ao remover o farmacêutico." });
    }
});

module.exports = router;