const db = require('../../db');

class MedicamentoRepository {
    constructor(database) {
        this.db = typeof database.getConnection === 'function'
            ? database.getConnection()
            : database;
    }

    validarDados({ nome_comercial, unidade_medida, validade, preco, quantidade }) {
        const precoNumerico = Number(preco);
        const qtdNumerica = Number(quantidade);

        const invalido =
            !nome_comercial ||
            !unidade_medida ||
            !validade ||
            isNaN(precoNumerico) ||
            precoNumerico <= 0 ||
            isNaN(qtdNumerica) ||
            qtdNumerica < 0;

        return { invalido, precoNumerico, qtdNumerica };
    }

    criar(dados) {
        const { precoNumerico, qtdNumerica } = this.validarDados(dados);

        const stmt = this.db.prepare(`
            INSERT INTO medicamentos (nome_comercial, nome_generico, unidade_medida, validade, preco, quantidade)
            VALUES (?, ?, ?, ?, ?, ?)
        `);

        const info = stmt.run(
            dados.nome_comercial.trim(),
            dados.nome_generico ? dados.nome_generico.trim() : null,
            dados.unidade_medida.trim(),
            dados.validade,
            precoNumerico,
            qtdNumerica
        );

        return {
            codigo: info.lastInsertRowid,
            nome_comercial: dados.nome_comercial,
            nome_generico: dados.nome_generico,
            unidade_medida: dados.unidade_medida,
            validade: dados.validade,
            preco: precoNumerico,
            quantidade: qtdNumerica
        };
    }

    listarTodos() {
        return this.db.prepare('SELECT * FROM medicamentos ORDER BY codigo DESC').all();
    }

    atualizar(codigo, dados) {
        const { precoNumerico, qtdNumerica } = this.validarDados(dados);

        const stmt = this.db.prepare(`
            UPDATE medicamentos
            SET nome_comercial = ?, nome_generico = ?, unidade_medida = ?, validade = ?, preco = ?, quantidade = ?
            WHERE codigo = ?
        `);

        const info = stmt.run(
            dados.nome_comercial.trim(),
            dados.nome_generico ? dados.nome_generico.trim() : null,
            dados.unidade_medida.trim(),
            dados.validade,
            precoNumerico,
            qtdNumerica,
            codigo
        );

        if (info.changes === 0) return null;

        return {
            codigo: Number(codigo),
            nome_comercial: dados.nome_comercial,
            nome_generico: dados.nome_generico,
            unidade_medida: dados.unidade_medida,
            validade: dados.validade,
            preco: precoNumerico,
            quantidade: qtdNumerica
        };
    }

    remover(codigo) {
        const stmt = this.db.prepare('DELETE FROM medicamentos WHERE codigo = ?');
        const info = stmt.run(codigo);
        return info.changes > 0;
    }
}

module.exports = new MedicamentoRepository(db);