const express = require('express');
const router = express.Router();
const db = require('../db');

router.use(express.json());

// Função auxiliar para validar se os itens existem no banco e consolidar duplicatas
function validarEPrepararItens(itens) {
    if (!Array.isArray(itens) || itens.length === 0) {
        throw { status: 400, message: "O pedido deve conter uma lista com pelo menos um item." };
    }

    const agrupados = new Map();

    for (const item of itens) {
        const { tipo, codigo, quantidade } = item || {};
        const qtdNum = Number(quantidade);
        const codNum = Number(codigo);

        if (!['medicamento', 'produto'].includes(tipo)) {
            throw { status: 400, message: "O tipo do item deve ser 'medicamento' ou 'produto'." };
        }

        if (!Number.isInteger(codNum) || codNum <= 0 || !Number.isInteger(qtdNum) || qtdNum <= 0) {
            throw { status: 400, message: "Cada item deve possuir 'codigo' e 'quantidade' inteira maior que zero." };
        }

        const chave = `${tipo}:${codNum}`;
        const atual = agrupados.get(chave);
        if (atual) {
            atual.quantidade += qtdNum;
        } else {
            agrupados.set(chave, { tipo, codigo: codNum, quantidade: qtdNum });
        }
    }

    const itensValidados = [];

    for (const entrada of agrupados.values()) {
        const tabela = entrada.tipo === 'medicamento' ? 'medicamentos' : 'produtos';
        const colunaNome = entrada.tipo === 'medicamento' ? 'nome_comercial' : 'nome';

        const registro = db.prepare(`SELECT codigo, ${colunaNome} AS nome FROM ${tabela} WHERE codigo = ?`).get(entrada.codigo);

        if (!registro) {
            throw { status: 404, message: `${entrada.tipo === 'medicamento' ? 'Medicamento' : 'Produto'} de código ${entrada.codigo} não encontrado.` };
        }

        itensValidados.push({
            tipo_item: entrada.tipo,
            item_codigo: entrada.codigo,
            nome: registro.nome,
            quantidade: entrada.quantidade
        });
    }

    return itensValidados;
}

// POST - Registrar novo pedido (/pedido)
router.post('/', (req, res) => {
    const { fornecedor, itens } = req.body || {};

    if (!fornecedor || !String(fornecedor).trim()) {
        return res.status(400).json({ erro: "O campo 'fornecedor' é obrigatório." });
    }

    try {
        const itensValidados = validarEPrepararItens(itens);
        const fornecedorFormatado = String(fornecedor).trim();

        const criarPedido = db.transaction(() => {
            const infoPedido = db.prepare(`
                INSERT INTO pedidos (fornecedor, status, data_pedido)
                VALUES (?, 'pendente', datetime('now', '-3 hours'))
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

// PUT - Editar fornecedor ou itens de um pedido pendente 
router.put('/:codigo', (req, res) => {
    const { codigo } = req.params;
    const { fornecedor, itens } = req.body || {};

    if (!fornecedor || !String(fornecedor).trim()) {
        return res.status(400).json({ erro: "O campo 'fornecedor' é obrigatório." });
    }

    try {
        const pedidoAtual = db.prepare(`SELECT * FROM pedidos WHERE codigo = ?`).get(codigo);

        if (!pedidoAtual) {
            return res.status(404).json({ erro: "Pedido não encontrado." });
        }

        if (pedidoAtual.status !== 'pendente') {
            return res.status(400).json({
                erro: `Não é possível editar este pedido pois o status atual é '${pedidoAtual.status}'.`
            });
        }

        const itensValidados = validarEPrepararItens(itens);
        const fornecedorFormatado = String(fornecedor).trim();

        const atualizarPedido = db.transaction(() => {
            db.prepare(`UPDATE pedidos SET fornecedor = ? WHERE codigo = ?`)
                .run(fornecedorFormatado, codigo);

            // Substitui os itens antigos pelos novos
            db.prepare(`DELETE FROM pedido_itens WHERE pedido_codigo = ?`).run(codigo);

            const stmtItem = db.prepare(`
                INSERT INTO pedido_itens (pedido_codigo, tipo_item, item_codigo, quantidade)
                VALUES (?, ?, ?, ?)
            `);

            for (const item of itensValidados) {
                stmtItem.run(codigo, item.tipo_item, item.item_codigo, item.quantidade);
            }
        });

        atualizarPedido();

        return res.status(200).json({
            message: "Pedido atualizado com sucesso!",
            pedido: {
                codigo: Number(codigo),
                fornecedor: fornecedorFormatado,
                status: 'pendente',
                itens: itensValidados
            }
        });
    } catch (error) {
        if (error.status) {
            return res.status(error.status).json({ erro: error.message });
        }
        console.error("Erro ao editar pedido:", error);
        return res.status(500).json({ erro: "Erro interno ao atualizar o pedido." });
    }
});

// PATCH - Confirmar recebimento do pedido e somar no estoque
router.patch('/:codigo/receber', (req, res) => {
    const { codigo } = req.params;

    try {
        const pedido = db.prepare(`SELECT * FROM pedidos WHERE codigo = ?`).get(codigo);

        if (!pedido){
            return res.status(404).json({ erro: "Pedido não encontrado."});
        }

        if (pedido.status !== 'pendente') {
            return res.status(400).json({
                erro: `Apenas pedidos pendentes podem ser recebidos. Status atual: '${pedido.status}'.`
            });
        }
        const itens = db.prepare(`SELECT * FROM pedido_itens WHERE pedido_codigo = ?`).all(codigo);      
        const receberPedido = db.transaction(() => {
            for (const item of itens) {
                const tabela = item.tipo_item === 'medicamento' ? 'medicamentos' : 'produtos';
                db.prepare(`UPDATE ${tabela} SET quantidade = quantidade + ? WHERE codigo = ?`)
                    .run(item.quantidade, item.item_codigo);
            }

            db.prepare(`UPDATE pedidos SET status = 'recebido' WHERE codigo = ?`).run(codigo);
        });

        receberPedido();

        return res.status(200).json({
            message: "Pedido marcado como recebido e estoque atualizado com sucesso!"
        });
    } catch (error) {
        console.error("Erro ao receber pedido:", error);
        return res.status(500).json({ erro: "Erro interno ao confirmar recebimento do pedido." });
    }
});

// DELETE - Cancelar pedido pendente com confirmação do gerente (/pedido/:codigo)
router.delete('/:codigo', (req, res) => {
    const { codigo } = req.params;
    const { cpf_gerente, senha_gerente } = req.body || {};

    if (!cpf_gerente || !senha_gerente) {
        return res.status(400).json({
            erro: "É necessário informar 'cpf_gerente' e 'senha_gerente' para confirmar o cancelamento."
        });
    }

    try {
        // 1. Valida credenciais de um gerente ativo
        const cpfLimpo = String(cpf_gerente).replace(/\D/g, '');
        const gerente = db.prepare(`
            SELECT Codigo, Nome FROM gerente 
            WHERE (Cpf = ? OR Cpf = ?) AND Senha = ? AND status = 'ativo'
        `).get(cpfLimpo, String(cpf_gerente).trim(), String(senha_gerente).trim());

        if (!gerente) {
            return res.status(401).json({
                erro: "Credenciais de gerente inválidas ou gerente inativo."
            });
        }

        // 2. Verifica se o pedido existe e está pendente
        const pedido = db.prepare(`SELECT * FROM pedidos WHERE codigo = ?`).get(codigo);

        if (!pedido) {
            return res.status(404).json({ erro: "Pedido não encontrado." });
        }

        if (pedido.status !== 'pendente') {
            return res.status(400).json({
                erro: `Não é possível cancelar este pedido pois o status atual é '${pedido.status}'.`
            });
        }

        // 3. Realiza o cancelamento lógico
        db.prepare(`UPDATE pedidos SET status = 'cancelado' WHERE codigo = ?`).run(codigo);

        return res.status(200).json({
            message: `Pedido #${codigo} cancelado com sucesso pelo gerente ${gerente.Nome}.`
        });
    } catch (error) {
        console.error("Erro ao cancelar pedido:", error);
        return res.status(500).json({ erro: "Erro interno ao cancelar o pedido." });
    }
});

module.exports = router;