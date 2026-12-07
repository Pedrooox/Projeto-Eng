const express = require('express');
const router = express.Router();
const db = require('../db');

// POST - Registrar novo pedido (/pedido)
router.post('/', (req, res) => {
    const { fornecedor, itens } = req.body;

    if (!fornecedor || !String(fornecedor).trim()) {
        return res.status(400).json({ erro: "O campo 'fornecedor' é obrigatório." });
    }

    try {
        const itensValidados = validarEPrepararItens(itens);
        const fornecedorFormatado = String(fornecedor).trim();

        const criarPedido = db.transaction(() => {
            const infoPedido = db.prepare(`
                INSERT INTO pedidos (fornecedor, status)
                VALUES (?, 'pendente')
            `).run(fornecedorFormatado);

            const pedidoCodigo = infoPedido.lastInsertRowid;

            const stmtItem = db.prepare(`
                INSERT INTO pedido_itens (pedido_codigo, tipo_item, item_codigo, quantidade)
                VALUES (?, ?, ?, ?)
            `);

            for (const item of itensValidados) {
                stmtItem.run(pedidoCodigo, item.tipo_item, item.item_codigo, item.quantidade);
            }

            return pedidoCodigo;
        });

        const codigoGerado = criarPedido();

        return res.status(201).json({
            message: "Pedido de abastecimento registrado com sucesso!",
            pedido: {
                codigo: codigoGerado,
                fornecedor: fornecedorFormatado,
                status: 'pendente',
                itens: itensValidados
            }
        });
    } catch (error) {
        if (error.status) {
            return res.status(error.status).json({ erro: error.message });
        }
        console.error("Erro ao cadastrar pedido:", error);
        return res.status(500).json({ erro: "Erro interno ao registrar o pedido." });
    }
});