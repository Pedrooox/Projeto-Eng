const express = require('express');
const router = express.Router();
const db = require('../db');

router.use(express.json());

const UNIDADES_PRE_SETADAS = [
    'unidade',
    'ml',
    'l',
    'g',
    'kg',
    'pacote',
    'caixa',
    'frasco',
    'kit'
];

function obterDataHojeLocal() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function validarCamposTextoProduto(nome, categoria, codBarrasFormatado) {
    if (!/[A-Za-zÀ-ÿ]/.test(nome.toString().trim())) {
        return "Nome inválido: o nome deve conter pelo menos uma letra.";
    }

    if (!/^[A-Za-zÀ-ÿ\s]+$/.test(categoria.toString().trim())) {
        return "Categoria inválida: a categoria deve conter apenas letras e espaços.";
    }

    if (codBarrasFormatado && !/^\d+$/.test(codBarrasFormatado)) {
        return "Código de barras inválido: deve conter apenas dígitos numéricos.";
    }

    return null;
}

function validarUnidadeMedida(unidadeRaw) {
    const texto = unidadeRaw !== undefined && unidadeRaw !== null ? String(unidadeRaw).trim() : '';
    if (!texto) {
        return { valida: false, erro: "Selecione uma unidade de medida válida." };
    }

    const minuscula = texto.toLowerCase();
    if (UNIDADES_PRE_SETADAS.includes(minuscula)) {
        return { valida: true, valor: minuscula };
    }

    // Aceita formato "<quantidade> <unidade_pre_setada>" (ex.: "250 ml", "1 unidade")
    const partes = texto.split(/\s+/);
    if (partes.length >= 2) {
        const qtd = Number(partes[0].replace(',', '.'));
        const tipo = partes.slice(1).join(' ').toLowerCase();
        if (!isNaN(qtd) && qtd > 0 && UNIDADES_PRE_SETADAS.includes(tipo)) {
            return { valida: true, valor: `${qtd} ${tipo}` };
        }
    }

    return {
        valida: false,
        erro: `Unidade de medida inválida. Escolha uma das opções: ${UNIDADES_PRE_SETADAS.join(', ')}.`
    };
}

function validarValidade(validadeRaw) {
    if (validadeRaw === undefined || validadeRaw === null || String(validadeRaw).trim() === '') {
        return { valida: true, valor: null };
    }

    const dataTexto = String(validadeRaw).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataTexto)) {
        return { valida: false, erro: "Data de validade inválida." };
    }

    const hoje = obterDataHojeLocal();
    if (dataTexto < hoje) {
        return { valida: false, erro: "A data de validade não pode ser anterior à data de hoje." };
    }

    return { valida: true, valor: dataTexto };
}

// Rota POST: Cadastrar produto não-medicamento (higiene, cosméticos, perfumaria, etc.)
router.post('/', (req, res) => {
    const { nome, categoria, marca, codigo_barras, unidade_medida, validade, preco, quantidade } = req.body || {};

    const precoNumerico = Number(preco);
    const qtdNumerica = quantidade !== undefined ? Number(quantidade) : 0;

    if (!nome || !nome.toString().trim() || !categoria || !categoria.toString().trim()) {
        return res.status(400).json({
            erro: "Campos obrigatórios ausentes: 'nome' e 'categoria' são obrigatórios."
        });
    }

    const codBarrasFormatado = codigo_barras && codigo_barras.toString().trim() ? codigo_barras.toString().trim() : null;

    const erroTexto = validarCamposTextoProduto(nome, categoria, codBarrasFormatado);
    if (erroTexto) {
        return res.status(400).json({ erro: erroTexto });
    }

    const unidCheck = validarUnidadeMedida(unidade_medida);
    if (!unidCheck.valida) {
        return res.status(400).json({ erro: unidCheck.erro });
    }

    const valCheck = validarValidade(validade);
    if (!valCheck.valida) {
        return res.status(400).json({ erro: valCheck.erro });
    }

    if (isNaN(precoNumerico) || precoNumerico <= 0) {
        return res.status(400).json({
            erro: "Preço inválido: o preço deve ser um número maior que zero."
        });
    }

    if (isNaN(qtdNumerica) || qtdNumerica < 0) {
        return res.status(400).json({
            erro: "Quantidade inválida: a quantidade deve ser um número maior ou igual a zero."
        });
    }

    // Verificar se já existe outro produto com o mesmo código de barras
    if (codBarrasFormatado) {
        const existeCodigo = db.prepare('SELECT codigo FROM produtos WHERE codigo_barras = ?').get(codBarrasFormatado);
        if (existeCodigo) {
            return res.status(409).json({
                erro: "Código de barras já cadastrado em outro produto."
            });
        }
    }

    try {
        const stmt = db.prepare(`
            INSERT INTO produtos (nome, categoria, marca, codigo_barras, unidade_medida, validade, preco, quantidade)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);

        const info = stmt.run(
            nome.toString().trim(),
            categoria.toString().trim(),
            marca ? marca.toString().trim() : null,
            codBarrasFormatado,
            unidCheck.valor,
            valCheck.valor,
            precoNumerico,
            qtdNumerica
        );

        return res.status(201).json({
            message: "Produto cadastrado com sucesso!",
            produto: {
                codigo: info.lastInsertRowid,
                nome: nome.toString().trim(),
                categoria: categoria.toString().trim(),
                marca: marca ? marca.toString().trim() : null,
                codigo_barras: codBarrasFormatado,
                unidade_medida: unidCheck.valor,
                validade: valCheck.valor,
                preco: precoNumerico,
                quantidade: qtdNumerica
            }
        });
    } catch (error) {
        console.error("Erro ao cadastrar produto:", error);
        return res.status(500).json({ erro: "Erro interno no servidor ao tentar cadastrar o produto." });
    }
});

// Rota GET: Listar produtos com suporte a busca/filtro por termo ou categoria
router.get('/', (req, res) => {
    const { termo, categoria } = req.query;

    try {
        let query = 'SELECT * FROM produtos';
        const params = [];
        const conditions = [];

        if (termo && termo.trim()) {
            conditions.push('(nome LIKE ? OR marca LIKE ? OR codigo_barras LIKE ?)');
            const termoLike = `%${termo.trim()}%`;
            params.push(termoLike, termoLike, termoLike);
        }

        if (categoria && categoria.trim()) {
            conditions.push('categoria LIKE ?');
            params.push(`%${categoria.trim()}%`);
        }

        if (conditions.length > 0) {
            query += ' WHERE ' + conditions.join(' AND ');
        }

        query += ' ORDER BY codigo DESC';

        const produtos = db.prepare(query).all(...params);
        return res.status(200).json(produtos);
    } catch (error) {
        console.error("Erro ao buscar produtos:", error);
        return res.status(500).json({ erro: "Erro ao buscar a listagem de produtos." });
    }
});

// Rota GET: Consultar produto por código
router.get('/:codigo', (req, res) => {
    const { codigo } = req.params;

    try {
        const produto = db.prepare('SELECT * FROM produtos WHERE codigo = ?').get(codigo);

        if (!produto) {
            return res.status(404).json({ erro: "Produto não encontrado." });
        }

        return res.status(200).json(produto);
    } catch (error) {
        console.error("Erro ao buscar produto por código:", error);
        return res.status(500).json({ erro: "Erro interno ao buscar o produto." });
    }
});

// Rota PUT: Atualizar produto por código
router.put('/:codigo', (req, res) => {
    const { codigo } = req.params;
    const { nome, categoria, marca, codigo_barras, unidade_medida, validade, preco, quantidade } = req.body || {};

    const precoNumerico = Number(preco);
    const qtdNumerica = Number(quantidade);

    if (!nome || !nome.toString().trim() || !categoria || !categoria.toString().trim()) {
        return res.status(400).json({
            erro: "Campos obrigatórios ausentes: 'nome' e 'categoria' são obrigatórios."
        });
    }

    const codBarrasFormatado = codigo_barras && codigo_barras.toString().trim() ? codigo_barras.toString().trim() : null;

    const erroTexto = validarCamposTextoProduto(nome, categoria, codBarrasFormatado);
    if (erroTexto) {
        return res.status(400).json({ erro: erroTexto });
    }

    const unidCheck = validarUnidadeMedida(unidade_medida);
    if (!unidCheck.valida) {
        return res.status(400).json({ erro: unidCheck.erro });
    }

    const valCheck = validarValidade(validade);
    if (!valCheck.valida) {
        return res.status(400).json({ erro: valCheck.erro });
    }

    if (isNaN(precoNumerico) || precoNumerico <= 0) {
        return res.status(400).json({
            erro: "Preço inválido: o preço deve ser um número maior que zero."
        });
    }

    if (isNaN(qtdNumerica) || qtdNumerica < 0) {
        return res.status(400).json({
            erro: "Quantidade inválida: a quantidade deve ser um número maior ou igual a zero."
        });
    }

    try {
        // Verificar se o produto existe
        const produtoExistente = db.prepare('SELECT * FROM produtos WHERE codigo = ?').get(codigo);
        if (!produtoExistente) {
            return res.status(404).json({ erro: "Produto não encontrado." });
        }

        // Verificar código de barras duplicado em outro produto
        if (codBarrasFormatado) {
            const barcodeInUse = db.prepare('SELECT codigo FROM produtos WHERE codigo_barras = ? AND codigo != ?').get(codBarrasFormatado, codigo);
            if (barcodeInUse) {
                return res.status(409).json({
                    erro: "Código de barras já utilizado por outro produto."
                });
            }
        }

        const stmt = db.prepare(`
            UPDATE produtos
            SET nome = ?, categoria = ?, marca = ?, codigo_barras = ?, unidade_medida = ?, validade = ?, preco = ?, quantidade = ?
            WHERE codigo = ?
        `);

        stmt.run(
            nome.toString().trim(),
            categoria.toString().trim(),
            marca ? marca.toString().trim() : null,
            codBarrasFormatado,
            unidCheck.valor,
            valCheck.valor,
            precoNumerico,
            qtdNumerica,
            codigo
        );

        return res.status(200).json({
            message: "Produto alterado com sucesso!",
            produto: {
                codigo: Number(codigo),
                nome: nome.toString().trim(),
                categoria: categoria.toString().trim(),
                marca: marca ? marca.toString().trim() : null,
                codigo_barras: codBarrasFormatado,
                unidade_medida: unidCheck.valor,
                validade: valCheck.valor,
                preco: precoNumerico,
                quantidade: qtdNumerica
            }
        });
    } catch (error) {
        console.error("Erro ao atualizar produto:", error);
        return res.status(500).json({ erro: "Erro interno ao atualizar o produto." });
    }
});

// Rota DELETE: Remover produto por código
router.delete('/:codigo', (req, res) => {
    const { codigo } = req.params;

    try {
        const stmt = db.prepare('DELETE FROM produtos WHERE codigo = ?');
        const info = stmt.run(codigo);

        if (info.changes === 0) {
            return res.status(404).json({ erro: "Produto não encontrado." });
        }

        return res.status(200).json({ message: "Produto removido com sucesso!" });
    } catch (error) {
        console.error("Erro ao deletar o produto:", error);
        return res.status(500).json({ erro: "Erro interno ao remover o produto." });
    }
});
router._helpers = {
    validarCamposTextoProduto,
    validarUnidadeMedida,
    validarValidade
};

module.exports = router;