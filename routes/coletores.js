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

// Remove pontuação para comparar CPF e telefone mesmo com formatações diferentes
function somenteDigitos(valor) {
    return valor ? valor.toString().replace(/\D/g, '') : '';
}

function normalizarNome(valor) {
    return String(valor || '').trim().replace(/\s+/g, ' ');
}

function validarNomeCompleto(nome) {
    const limpo = normalizarNome(nome);
    if (limpo.length < 2) return false;
    return /^[A-Za-zÀ-ÖØ-öø-ÿ]+(?:\s[A-Za-zÀ-ÖØ-öø-ÿ]+)+$/.test(limpo) ||
           /^[A-Za-zÀ-ÖØ-öø-ÿ]{2,}$/.test(limpo);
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

// Verifica se já existe outro coletor com o mesmo CPF ou telefone
function verificarDuplicidade(cpfFormatado, telefoneFormatado, ignorarCodigo = null) {
    const cpfDigitos = somenteDigitos(cpfFormatado);
    const telDigitos = somenteDigitos(telefoneFormatado);

    const filtroCodigo = ignorarCodigo !== null ? ' AND codigo != ?' : '';
    const extraParams = ignorarCodigo !== null ? [ignorarCodigo] : [];

    const cpfDuplicado = db.prepare(`
        SELECT codigo FROM coletores
        WHERE (cpf = ? OR (? != '' AND replace(replace(replace(cpf, '.', ''), '-', ''), ' ', '') = ?))${filtroCodigo}
    `).get(cpfFormatado, cpfDigitos, cpfDigitos, ...extraParams);

    if (cpfDuplicado) {
        return { erro: "CPF já cadastrado para outro coletor." };
    }

    const telefoneDuplicado = db.prepare(`
        SELECT codigo FROM coletores
        WHERE (telefone = ? OR (? != '' AND replace(replace(replace(replace(replace(telefone, '(', ''), ')', ''), '-', ''), ' ', ''), '+', '') = ?))${filtroCodigo}
    `).get(telefoneFormatado, telDigitos, telDigitos, ...extraParams);

    if (telefoneDuplicado) {
        return { erro: "Telefone já cadastrado para outro coletor." };
    }

    return null;
}

// Valida e normaliza campos obrigatórios de entrada para cadastro/edição
function validarCamposColetor(body, exigirSenha = true) {
    const { nome_completo, nome, cpf, telefone, senha } = body || {};
    const nomeValor = nome_completo !== undefined ? nome_completo : nome;

    if (!nomeValor || !nomeValor.toString().trim()) {
        return { erro: "O campo 'nome_completo' é obrigatório." };
    }
    if (!validarNomeCompleto(nomeValor)) {
        return { erro: "O campo 'nome_completo' deve conter apenas letras e espaços (sem números ou símbolos)." };
    }

    if (!cpf || !cpf.toString().trim()) {
        return { erro: "O campo 'cpf' é obrigatório." };
    }
    if (!validarCPF(cpf)) {
        return { erro: "O campo 'cpf' deve ser um CPF válido com 11 dígitos." };
    }

    if (!telefone || !telefone.toString().trim()) {
        return { erro: "O campo 'telefone' é obrigatório." };
    }
    if (!validarTelefone(telefone)) {
        return { erro: "O campo 'telefone' deve conter 11 dígitos no padrão com DDD (ex: 44999998888)." };
    }

    const senhaTrimmed = senha ? senha.toString().trim() : '';
    if (exigirSenha && !senhaTrimmed) {
        return { erro: "O campo 'senha' é obrigatório." };
    }
    if (senhaTrimmed && senhaTrimmed.length < 4) {
        return { erro: "O campo 'senha' deve ter pelo menos 4 caracteres." };
    }

    return {
        dados: {
            nomeFormatado: normalizarNome(nomeValor),
            cpfFormatado: cpf.toString().trim(),
            telefoneFormatado: telefone.toString().trim(),
            senhaFormatada: senhaTrimmed || null
        }
    };
}

// Rota POST: Cadastrar novo coletor (/coletor)
router.post('/', (req, res) => {
    const { erro, dados } = validarCamposColetor(req.body, true);
    if (erro) {
        return res.status(400).json({ erro });
    }

    const { nomeFormatado, cpfFormatado, telefoneFormatado, senhaFormatada } = dados;

    const duplicidade = verificarDuplicidade(cpfFormatado, telefoneFormatado);
    if (duplicidade) {
        return res.status(409).json(duplicidade);
    }

    try {
        const stmt = db.prepare(`
            INSERT INTO coletores (nome_completo, cpf, telefone, senha, status, data_cadastro)
            VALUES (?, ?, ?, ?, 'ativo', datetime('now', '-3 hours'))
        `);

        const info = stmt.run(nomeFormatado, cpfFormatado, telefoneFormatado, senhaFormatada);

        return res.status(201).json({
            message: "Coletor cadastrado com sucesso!",
            coletor: {
                codigo: info.lastInsertRowid,
                nome_completo: nomeFormatado,
                cpf: cpfFormatado,
                telefone: telefoneFormatado,
                status: 'ativo'
            }
        });
    } catch (error) {
        if (error.message && error.message.includes('UNIQUE constraint failed')) {
            return res.status(409).json({ erro: "Já existe um coletor cadastrado com o CPF ou telefone informado." });
        }
        console.error("Erro ao cadastrar coletor:", error);
        return res.status(500).json({ erro: "Erro interno no servidor ao tentar cadastrar o coletor." });
    }
});

// Rota GET: Listar coletores com suporte a busca por termo e filtro de status (/coletor)
router.get('/', (req, res) => {
    const { termo, status } = req.query;

    try {
        let query = 'SELECT codigo, nome_completo, cpf, telefone, status, data_cadastro FROM coletores';
        const params = [];
        const conditions = [];

        if (status && status.toLowerCase() === 'todos') {
            // Lista todos os registros independente do status
        } else if (status) {
            conditions.push('status = ?');
            params.push(status.toLowerCase());
        } else {
            conditions.push("status = 'ativo'");
        }

        if (termo && termo.trim()) {
            conditions.push('(nome_completo LIKE ? OR cpf LIKE ? OR telefone LIKE ?)');
            const termoLike = `%${termo.trim()}%`;
            params.push(termoLike, termoLike, termoLike);
        }

        if (conditions.length > 0) {
            query += ' WHERE ' + conditions.join(' AND ');
        }

        query += ' ORDER BY codigo DESC';

        const coletores = db.prepare(query).all(...params);
        return res.status(200).json(coletores);
    } catch (error) {
        console.error("Erro ao listar coletores:", error);
        return res.status(500).json({ erro: "Erro interno ao buscar a lista de coletores." });
    }
});

// Rota GET: Consultar coletor específico por código (/coletor/:codigo)
router.get('/:codigo', (req, res) => {
    const { codigo } = req.params;

    try {
        const coletor = db.prepare(`
            SELECT codigo, nome_completo, cpf, telefone, status, data_cadastro
            FROM coletores
            WHERE codigo = ? AND status = 'ativo'
        `).get(codigo);

        if (!coletor) {
            return res.status(404).json({ erro: "Coletor não encontrado." });
        }

        return res.status(200).json(coletor);
    } catch (error) {
        console.error("Erro ao buscar coletor:", error);
        return res.status(500).json({ erro: "Erro interno ao buscar dados do coletor." });
    }
});

// Rota PUT: Editar dados do coletor (/coletor/:codigo)
router.put('/:codigo', (req, res) => {
    const { codigo } = req.params;
    const { erro, dados } = validarCamposColetor(req.body, false);
    if (erro) {
        return res.status(400).json({ erro });
    }

    const { nomeFormatado, cpfFormatado, telefoneFormatado, senhaFormatada } = dados;

    try {
        const existente = db.prepare("SELECT * FROM coletores WHERE codigo = ? AND status = 'ativo'").get(codigo);
        if (!existente) {
            return res.status(404).json({ erro: "Coletor não encontrado." });
        }

        const duplicidade = verificarDuplicidade(cpfFormatado, telefoneFormatado, codigo);
        if (duplicidade) {
            return res.status(409).json(duplicidade);
        }

        const senhaFinal = senhaFormatada || existente.senha;

        db.prepare(`
            UPDATE coletores
            SET nome_completo = ?, cpf = ?, telefone = ?, senha = ?
            WHERE codigo = ?
        `).run(nomeFormatado, cpfFormatado, telefoneFormatado, senhaFinal, codigo);

        return res.status(200).json({
            message: "Dados do coletor atualizados com sucesso!",
            coletor: {
                codigo: Number(codigo),
                nome_completo: nomeFormatado,
                cpf: cpfFormatado,
                telefone: telefoneFormatado,
                status: existente.status
            }
        });
    } catch (error) {
        if (error.message && error.message.includes('UNIQUE constraint failed')) {
            return res.status(409).json({ erro: "Já existe outro coletor cadastrado com o CPF ou telefone informado." });
        }
        console.error("Erro ao atualizar coletor:", error);
        return res.status(500).json({ erro: "Erro interno ao atualizar dados do coletor." });
    }
});

// Rota DELETE: Excluir coletor mediante confirmação (/coletor/:codigo)
router.delete('/:codigo', (req, res) => {
    const { codigo } = req.params;
    const { confirmacao } = req.body || {};
    const confirmacaoQuery = req.query.confirmacao;

    if (confirmacao === false || confirmacaoQuery === 'false') {
        return res.status(400).json({
            erro: "Exclusão cancelada: é necessário confirmar a remoção do coletor."
        });
    }

    try {
        const coletor = db.prepare("SELECT codigo, nome_completo FROM coletores WHERE codigo = ? AND status = 'ativo'").get(codigo);
        if (!coletor) {
            return res.status(404).json({ erro: "Coletor não encontrado." });
        }

        if (req.query.hard === 'true') {
            db.prepare('DELETE FROM coletores WHERE codigo = ?').run(codigo);
        } else {
            db.prepare("UPDATE coletores SET status = 'inativo' WHERE codigo = ?").run(codigo);
        }

        return res.status(200).json({
            message: "Coletor removido com sucesso!",
            codigo: Number(codigo),
            nome_completo: coletor.nome_completo
        });
    } catch (error) {
        console.error("Erro ao remover coletor:", error);
        return res.status(500).json({ erro: "Erro interno ao remover o coletor." });
    }
});

module.exports = router;