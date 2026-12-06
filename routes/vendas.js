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

module.exports = router;
