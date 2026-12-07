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

// GET - Listar todos os pedidos com seus respectivos itens (/pedido)
router.get('/', (req, res) => {
    try {
        const pedidos = db.prepare(`
            SELECT codigo, fornecedor, status, data_pedido
            FROM pedidos
            ORDER BY codigo DESC
        `).all();

        const stmtItens = db.prepare(`
            SELECT 
                pi.codigo,
                pi.tipo_item,
                pi.item_codigo,
                pi.quantidade,
                CASE 
                    WHEN pi.tipo_item = 'medicamento' THEN m.nome_comercial
                    ELSE p.nome
                END AS nome_item
            FROM pedido_itens pi
            LEFT JOIN medicamentos m ON pi.tipo_item = 'medicamento' AND pi.item_codigo = m.codigo
            LEFT JOIN produtos p ON pi.tipo_item = 'produto' AND pi.item_codigo = p.codigo
            WHERE pi.pedido_codigo = ?
        `);

        const resultado = pedidos.map(pedido => ({
            ...pedido,
            itens: stmtItens.all(pedido.codigo)
        }));

        return res.status(200).json(resultado);
    } catch (error) {
        console.error("Erro ao listar pedidos:", error);
        return res.status(500).json({ erro: "Erro interno ao listar os pedidos." });
    }
});