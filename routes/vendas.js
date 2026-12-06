const express = require('express');
const router = express.Router();
const db = require('../db');

router.use(express.json());

// Busca um item específico no catálogo (medicamentos ou produtos)
function buscarItemCatalogo(tipoItem, codigo) {
    if (tipoItem === 'medicamento') {
        const med = db.prepare(`
            SELECT codigo, nome_comercial AS nome, nome_generico AS detalhe, unidade_medida, preco, quantidade
            FROM medicamentos
            WHERE codigo = ?
        `).get(codigo);
        return med ? { tipo_item: 'medicamento', ...med } : null;
    }

    if (tipoItem === 'produto') {
        const prod = db.prepare(`
            SELECT codigo, nome, marca AS detalhe, unidade_medida, preco, quantidade
            FROM produtos
            WHERE codigo = ?
        `).get(codigo);
        return prod ? { tipo_item: 'produto', ...prod } : null;
    }

    return null;
}

// Busca cliente ativo pelo CPF (aceita com ou sem pontuação)
function buscarClienteAtivoPorCpf(cpf) {
    const cpfLimpo = cpf ? cpf.toString().replace(/\D/g, '') : '';
    const cpfTexto = cpf ? cpf.toString().trim() : '';

    if (!cpfLimpo && !cpfTexto) return null;

    return db.prepare(`
        SELECT Codigo AS codigo, Cpf AS cpf, Nome AS nome, Email AS email, status
        FROM cliente
        WHERE (Cpf = ? OR (? != '' AND replace(replace(replace(Cpf, '.', ''), '-', ''), ' ', '') = ?))
          AND status = 'ativo'
    `).get(cpfTexto, cpfLimpo, cpfLimpo);
}

// Valida se o item existe e possui saldo suficiente em estoque
function validarDisponibilidadeItem(tipoItemRaw, codigoRaw, quantidadeRaw) {
    const tipoItem = tipoItemRaw ? tipoItemRaw.toString().trim().toLowerCase() : '';
    const codigo = Number(codigoRaw);
    const quantidade = Number(quantidadeRaw);

    if (tipoItem !== 'medicamento' && tipoItem !== 'produto') {
        return { status: 400, erro: "O campo 'tipo_item' deve ser 'medicamento' ou 'produto'." };
    }

    if (!Number.isInteger(codigo) || codigo <= 0) {
        return { status: 400, erro: "O código do item é inválido." };
    }

    if (!Number.isInteger(quantidade) || quantidade <= 0) {
        return { status: 400, erro: "A quantidade deve ser um número inteiro maior que zero." };
    }

    const item = buscarItemCatalogo(tipoItem, codigo);
    if (!item) {
        return { status: 404, erro: `${tipoItem === 'medicamento' ? 'Medicamento' : 'Produto'} de código ${codigo} não encontrado.` };
    }

    if (item.quantidade < quantidade) {
        return {
            status: 400,
            erro: `Estoque insuficiente para '${item.nome}'. Disponível: ${item.quantidade}.`,
            estoque_atual: item.quantidade
        };
    }

    return { item, quantidade };
}

// Rota GET: Buscar medicamentos e produtos por código ou nome para adicionar à venda (/venda/itens)
router.get('/itens', (req, res) => {
    const { termo, tipo } = req.query;
    const termoLimpo = termo ? termo.toString().trim() : '';
    const tipoFiltro = tipo ? tipo.toString().trim().toLowerCase() : '';

    try {
        const resultados = [];

        if (!tipoFiltro || tipoFiltro === 'medicamento') {
            let sqlMed = `
                SELECT 'medicamento' AS tipo_item, codigo, nome_comercial AS nome, nome_generico AS detalhe, unidade_medida, preco, quantidade
                FROM medicamentos
            `;
            const paramsMed = [];

            if (termoLimpo) {
                sqlMed += ' WHERE CAST(codigo AS TEXT) = ? OR nome_comercial LIKE ? OR nome_generico LIKE ?';
                const like = `%${termoLimpo}%`;
                paramsMed.push(termoLimpo, like, like);
            }

            sqlMed += ' ORDER BY codigo DESC';
            resultados.push(...db.prepare(sqlMed).all(...paramsMed));
        }

        if (!tipoFiltro || tipoFiltro === 'produto') {
            let sqlProd = `
                SELECT 'produto' AS tipo_item, codigo, nome, marca AS detalhe, unidade_medida, preco, quantidade
                FROM produtos
            `;
            const paramsProd = [];

            if (termoLimpo) {
                sqlProd += ' WHERE CAST(codigo AS TEXT) = ? OR nome LIKE ? OR marca LIKE ? OR codigo_barras LIKE ?';
                const like = `%${termoLimpo}%`;
                paramsProd.push(termoLimpo, like, like, like);
            }

            sqlProd += ' ORDER BY codigo DESC';
            resultados.push(...db.prepare(sqlProd).all(...paramsProd));
        }

        return res.status(200).json(resultados);
    } catch (error) {
        console.error("Erro ao buscar itens para venda:", error);
        return res.status(500).json({ erro: "Erro interno ao buscar itens disponíveis para venda." });
    }
});

// Rota GET: Consultar cliente ativo por CPF para aplicar 10% de desconto (/venda/cliente/:cpf)
router.get('/cliente/:cpf', (req, res) => {
    const { cpf } = req.params;

    try {
        const cliente = buscarClienteAtivoPorCpf(cpf);
        if (!cliente) {
            return res.status(404).json({
                elegivel_desconto: false,
                erro: "Cliente não encontrado ou inativo."
            });
        }

        return res.status(200).json({
            elegivel_desconto: true,
            desconto_percentual: 10,
            cliente
        });
    } catch (error) {
        console.error("Erro ao consultar cliente por CPF:", error);
        return res.status(500).json({ erro: "Erro interno ao verificar CPF do cliente." });
    }
});

// Rota POST: Validar disponibilidade de estoque antes de adicionar item ao carrinho (/venda/validar-item)
router.post('/validar-item', (req, res) => {
    const { tipo_item, tipo, codigo, item_codigo, quantidade } = req.body || {};
    const tipoValor = tipo_item !== undefined ? tipo_item : tipo;
    const codigoValor = codigo !== undefined ? codigo : item_codigo;

    try {
        const resultado = validarDisponibilidadeItem(tipoValor, codigoValor, quantidade);
        if (resultado.erro) {
            return res.status(resultado.status).json({
                disponivel: false,
                erro: resultado.erro,
                ...(resultado.estoque_atual !== undefined ? { estoque_atual: resultado.estoque_atual } : {})
            });
        }

        const subtotal = Number((resultado.item.preco * resultado.quantidade).toFixed(2));
        return res.status(200).json({
            disponivel: true,
            item: {
                ...resultado.item,
                quantidade_solicitada: resultado.quantidade,
                subtotal
            }
        });
    } catch (error) {
        console.error("Erro ao validar item da venda:", error);
        return res.status(500).json({ erro: "Erro interno ao validar disponibilidade do item." });
    }
});

module.exports = router;
