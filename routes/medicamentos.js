const express = require('express');
const router = express.Router();
const medicamentoRepo = require('./repositories/MedicamentoRepository');

router.use(express.json());

// Rota POST: Cadastrar medicamento
router.post("/", (req, res) => {
    const { invalido, validadeVencida, unidadeInvalida } = medicamentoRepo.validarDados(req.body);
    if (invalido) {
        let mensagemErro = "Campos obrigatórios ausentes, preço ou quantidade inválidos.";
        if (validadeVencida) {
            mensagemErro = "A data de validade não pode ser anterior à data de hoje.";
        } else if (unidadeInvalida) {
            mensagemErro = "Informe uma quantidade válida e selecione uma unidade de medida.";
        }

        return res.status(400).json({ erro: mensagemErro });
    }

    if (medicamentoRepo.codigoBarrasDuplicado(req.body.codigo_barras)) {
        return res.status(409).json({ erro: "Código de barras já cadastrado em outro medicamento." });
    }

    try {
        const medicamento = medicamentoRepo.criar(req.body);
        return res.status(201).json({
            message: "Medicamento cadastrado com sucesso!",
            medicamento
        });
    } catch (error) {
        if (error.message && error.message.includes("UNIQUE constraint failed")) {
            return res.status(409).json({ erro: "Código de barras já cadastrado em outro medicamento." });
        }
        console.error("Erro ao inserir medicamento:", error);
        return res.status(500).json({ error: "Erro interno no servidor ao tentar cadastrar o medicamento." });
    }
});

// Rota GET: Listar catálogo de medicamentos
router.get("/", (req, res) => {
    try {
        const medicamentos = medicamentoRepo.listarTodos();
        return res.status(200).json(medicamentos);
    } catch (error) {
        console.error("Erro ao buscar medicamentos:", error);
        return res.status(500).json({ error: "Erro ao buscar a listagem de medicamentos." });
    }
});

// Rota PUT: Alterar medicamento por código
router.put("/:codigo", (req, res) => {
    const { codigo } = req.params;
    const { invalido, validadeVencida, unidadeInvalida } = medicamentoRepo.validarDados(req.body);

    if (invalido) {
        let mensagemErro = "Campos obrigatórios ausentes, preço ou quantidade inválidos.";
        if (validadeVencida) {
            mensagemErro = "A data de validade não pode ser anterior à data de hoje.";
        } else if (unidadeInvalida) {
            mensagemErro = "Informe uma quantidade válida e selecione uma unidade de medida.";
        }

        return res.status(400).json({ erro: mensagemErro });
    }

    if (medicamentoRepo.codigoBarrasDuplicado(req.body.codigo_barras, codigo)) {
        return res.status(409).json({ erro: "Código de barras já utilizado por outro medicamento." });
    }

    try {
        const medicamento = medicamentoRepo.atualizar(codigo, req.body);
        if (!medicamento) {
            return res.status(404).json({ erro: "Medicamento não encontrado." });
        }

        return res.status(200).json({
            message: "Medicamento alterado com sucesso!",
            medicamento
        });
    } catch (error) {
        if (error.message && error.message.includes("UNIQUE constraint failed")) {
            return res.status(409).json({ erro: "Código de barras já utilizado por outro medicamento." });
        }
        console.error("Erro ao atualizar medicamento:", error);
        return res.status(500).json({ error: "Erro interno ao atualizar o medicamento." });
    }
});

// Rota DELETE: deletar algum medicamento
router.delete("/:codigo", (req, res) => {
    const { codigo } = req.params;

    try {
        const removido = medicamentoRepo.remover(codigo);
        if (!removido) {
            return res.status(404).json({ erro: "Medicamento não encontrado." });
        }

        return res.status(200).json({ message: "Medicamento removido com sucesso!" });
    } catch (error) {
        console.error("Erro ao deletar o medicamento:", error);
        return res.status(500).json({ error: "Erro interno ao remover o medicamento." });
    }
});

module.exports = router;