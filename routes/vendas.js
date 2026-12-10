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
            SELECT codigo, nome, marca AS detalhe, codigo_barras, unidade_medida, preco, quantidade
            FROM produtos
            WHERE codigo = ?
        `).get(codigo);
        return prod ? { tipo_item: 'produto', ...prod } : null;
    }

    return null;
}

// Busca produto pelo código de barras
function buscarProdutoPorCodigoBarras(codigoBarras) {
    const codigoLimpo = codigoBarras ? codigoBarras.toString().trim() : '';
    if (!codigoLimpo) return null;

    const prod = db.prepare(`
        SELECT codigo, nome, marca AS detalhe, codigo_barras, unidade_medida, preco, quantidade
        FROM produtos
        WHERE codigo_barras = ?
    `).get(codigoLimpo);

    return prod ? { tipo_item: 'produto', ...prod } : null;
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

// Rota GET: Consultar produto por código de barras (/venda/codigo-barras/:codigo)
router.get('/codigo-barras/:codigo', (req, res) => {
    const codigoBarras = req.params.codigo ? req.params.codigo.toString().trim() : '';

    if (!codigoBarras) {
        return res.status(400).json({ erro: "Informe um código de barras válido." });
    }

    try {
        const produto = buscarProdutoPorCodigoBarras(codigoBarras);
        if (!produto) {
            return res.status(404).json({ erro: `Nenhum produto encontrado com o código de barras '${codigoBarras}'.` });
        }

        return res.status(200).json(produto);
    } catch (error) {
        console.error("Erro ao consultar produto por código de barras:", error);
        return res.status(500).json({ erro: "Erro interno ao consultar produto por código de barras." });
    }
});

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
                SELECT 'produto' AS tipo_item, codigo, nome, marca AS detalhe, codigo_barras, unidade_medida, preco, quantidade
                FROM produtos
            `;
            const paramsProd = [];

            if (termoLimpo) {
                sqlProd += ' WHERE CAST(codigo AS TEXT) = ? OR nome LIKE ? OR marca LIKE ? OR codigo_barras = ? OR codigo_barras LIKE ?';
                const like = `%${termoLimpo}%`;
                paramsProd.push(termoLimpo, like, like, termoLimpo, like);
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

// Rota POST: Realizar venda com cálculo total, 10% de desconto para cliente ativo e baixa automática no estoque (/venda)
router.post('/', (req, res) => {
    const { cpf_cliente, cpf, itens } = req.body || {};
    const cpfValor = cpf_cliente !== undefined ? cpf_cliente : cpf;

    if (!Array.isArray(itens) || itens.length === 0) {
        return res.status(400).json({ erro: "Informe ao menos um item para realizar a venda." });
    }

    // Agrupa itens iguais no carrinho para validar a quantidade total contra o estoque
    const itensAgrupados = new Map();
    for (const item of itens) {
        const tipoValor = item?.tipo_item !== undefined ? item.tipo_item : item?.tipo;
        const codigoValor = item?.codigo !== undefined ? item.codigo : item?.item_codigo;
        const qtdValor = Number(item?.quantidade);

        const tipoNorm = tipoValor ? tipoValor.toString().trim().toLowerCase() : '';
        const codNum = Number(codigoValor);

        if ((tipoNorm !== 'medicamento' && tipoNorm !== 'produto') || !Number.isInteger(codNum) || codNum <= 0) {
            return res.status(400).json({ erro: "Cada item deve informar 'tipo_item' ('medicamento' ou 'produto') e 'codigo' válido." });
        }

        if (!Number.isInteger(qtdValor) || qtdValor <= 0) {
            return res.status(400).json({ erro: "A quantidade de cada item deve ser um número inteiro maior que zero." });
        }

        const chave = `${tipoNorm}:${codNum}`;
        const atual = itensAgrupados.get(chave);
        if (atual) {
            atual.quantidade += qtdValor;
        } else {
            itensAgrupados.set(chave, { tipo_item: tipoNorm, codigo: codNum, quantidade: qtdValor });
        }
    }

    try {
        let clienteAtivo = null;
        if (cpfValor && cpfValor.toString().trim()) {
            clienteAtivo = buscarClienteAtivoPorCpf(cpfValor);
            if (!clienteAtivo) {
                return res.status(404).json({ erro: "Cliente não encontrado ou inativo para aplicação de desconto." });
            }
        }

        const registrarVenda = db.transaction(() => {
            const itensProcessados = [];
            let subtotalGeral = 0;

            for (const entrada of itensAgrupados.values()) {
                const check = validarDisponibilidadeItem(entrada.tipo_item, entrada.codigo, entrada.quantidade);
                if (check.erro) {
                    const err = new Error(check.erro);
                    err.statusCode = check.status;
                    err.estoque_atual = check.estoque_atual;
                    throw err;
                }

                const subtotalItem = Number((check.item.preco * check.quantidade).toFixed(2));
                subtotalGeral = Number((subtotalGeral + subtotalItem).toFixed(2));

                itensProcessados.push({
                    tipo_item: check.item.tipo_item,
                    item_codigo: check.item.codigo,
                    nome_item: check.item.nome,
                    quantidade: check.quantidade,
                    preco_unitario: check.item.preco,
                    subtotal: subtotalItem
                });
            }

            const descontoPercentual = clienteAtivo ? 10 : 0;
            const desconto = clienteAtivo ? Number((subtotalGeral * 0.10).toFixed(2)) : 0;
            const valorTotal = Number((subtotalGeral - desconto).toFixed(2));

            const vendaInfo = db.prepare(`
                INSERT INTO vendas (cliente_codigo, cliente_cpf, subtotal, desconto, valor_total, data_venda)
                VALUES (?, ?, ?, ?, ?, datetime('now', '-3 hours'))
            `).run(
                clienteAtivo ? clienteAtivo.codigo : null,
                clienteAtivo ? clienteAtivo.cpf : null,
                subtotalGeral,
                desconto,
                valorTotal
            );

            const vendaCodigo = vendaInfo.lastInsertRowid;

            const insertItem = db.prepare(`
                INSERT INTO itens_venda (venda_codigo, tipo_item, item_codigo, nome_item, quantidade, preco_unitario, subtotal)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `);

            const baixaMedicamento = db.prepare('UPDATE medicamentos SET quantidade = quantidade - ? WHERE codigo = ? AND quantidade >= ?');
            const baixaProduto = db.prepare('UPDATE produtos SET quantidade = quantidade - ? WHERE codigo = ? AND quantidade >= ?');

            for (const itemVenda of itensProcessados) {
                insertItem.run(
                    vendaCodigo,
                    itemVenda.tipo_item,
                    itemVenda.item_codigo,
                    itemVenda.nome_item,
                    itemVenda.quantidade,
                    itemVenda.preco_unitario,
                    itemVenda.subtotal
                );

                const stmtBaixa = itemVenda.tipo_item === 'medicamento' ? baixaMedicamento : baixaProduto;
                const upd = stmtBaixa.run(itemVenda.quantidade, itemVenda.item_codigo, itemVenda.quantidade);
                if (upd.changes !== 1) {
                    const err = new Error(`Falha ao dar baixa no estoque do item '${itemVenda.nome_item}'.`);
                    err.statusCode = 400;
                    throw err;
                }
            }

            const vendaSalva = db.prepare('SELECT data_venda FROM vendas WHERE codigo = ?').get(vendaCodigo);

            return {
                codigo: vendaCodigo,
                cliente: clienteAtivo ? { codigo: clienteAtivo.codigo, nome: clienteAtivo.nome, cpf: clienteAtivo.cpf } : null,
                itens: itensProcessados,
                subtotal: subtotalGeral,
                desconto_percentual: descontoPercentual,
                desconto,
                valor_total: valorTotal,
                data_venda: vendaSalva ? vendaSalva.data_venda : null
            };
        });

        const resumoVenda = registrarVenda();

        return res.status(201).json({
            message: "Venda realizada com sucesso!",
            venda: resumoVenda
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({
                erro: error.message,
                ...(error.estoque_atual !== undefined ? { estoque_atual: error.estoque_atual } : {})
            });
        }
        console.error("Erro ao realizar venda:", error);
        return res.status(500).json({ erro: "Erro interno no servidor ao tentar realizar a venda." });
    }
});

// Rota GET: Listar histórico de vendas realizadas (/venda)
router.get('/', (req, res) => {
    try {
        const vendas = db.prepare(`
            SELECT v.codigo, v.cliente_codigo, v.cliente_cpf, c.Nome AS cliente_nome,
                   v.subtotal, v.desconto, v.valor_total, v.data_venda,
                   (SELECT COUNT(*) FROM itens_venda iv WHERE iv.venda_codigo = v.codigo) AS total_itens
            FROM vendas v
            LEFT JOIN cliente c ON c.Codigo = v.cliente_codigo
            ORDER BY v.codigo DESC
        `).all();

        return res.status(200).json(vendas);
    } catch (error) {
        console.error("Erro ao listar vendas:", error);
        return res.status(500).json({ erro: "Erro interno ao buscar o histórico de vendas." });
    }
});

// Rota GET: Consultar resumo detalhado de uma venda específica (/venda/:codigo)
router.get('/:codigo', (req, res) => {
    const { codigo } = req.params;

    try {
        const venda = db.prepare(`
            SELECT v.codigo, v.cliente_codigo, v.cliente_cpf, c.Nome AS cliente_nome,
                   v.subtotal, v.desconto, v.valor_total, v.data_venda
            FROM vendas v
            LEFT JOIN cliente c ON c.Codigo = v.cliente_codigo
            WHERE v.codigo = ?
        `).get(codigo);

        if (!venda) {
            return res.status(404).json({ erro: "Venda não encontrada." });
        }

        const itens = db.prepare(`
            SELECT codigo, tipo_item, item_codigo, nome_item, quantidade, preco_unitario, subtotal
            FROM itens_venda
            WHERE venda_codigo = ?
        `).all(codigo);

        return res.status(200).json({
            ...venda,
            itens
        });
    } catch (error) {
        console.error("Erro ao consultar venda:", error);
        return res.status(500).json({ erro: "Erro interno ao consultar os detalhes da venda." });
    }
});

module.exports = router;