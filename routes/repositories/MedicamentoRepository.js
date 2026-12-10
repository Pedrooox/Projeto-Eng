const db = require('../../db');

const UNIDADES_PERMITIDAS = ['mg', 'g', 'mcg', 'mL', 'L', 'UI', 'comprimido', 'cápsula', 'gota', '%'];

class MedicamentoRepository {
    constructor(database) {
        this.db = typeof database.getConnection === 'function'
            ? database.getConnection()
            : database;
    }

    _obterDataHojeLocal() {
        const agora = new Date();
        const ano = agora.getFullYear();
        const mes = String(agora.getMonth() + 1).padStart(2, '0');
        const dia = String(agora.getDate()).padStart(2, '0');
        return `${ano}-${mes}-${dia}`;
    }

    _formatarCodigoBarras(codigoBarras) {
        if (codigoBarras === undefined || codigoBarras === null) return null;
        const limpo = String(codigoBarras).trim();
        return limpo ? limpo : null;
    }

    _contemLetra(texto) {
        return /\p{L}/u.test(String(texto || ''));
    }

    validarDados({ nome_comercial, nome_generico, codigo_barras, unidade_medida, validade, preco, quantidade }) {
        const precoNumerico = Number(preco);
        const qtdNumerica = Number(quantidade);
        const hoje = this._obterDataHojeLocal();
        const validadeVencida = typeof validade === 'string' && validade.trim() !== '' && validade < hoje;

        const nomeComercialTexto = typeof nome_comercial === 'string' ? nome_comercial.trim() : '';
        const nomeComercialInvalido = !nomeComercialTexto || !this._contemLetra(nomeComercialTexto);

        const nomeGenericoTexto = typeof nome_generico === 'string' ? nome_generico.trim() : '';
        const nomeGenericoInvalido = nomeGenericoTexto !== '' && !this._contemLetra(nomeGenericoTexto);

        const cb = this._formatarCodigoBarras(codigo_barras);
        const codigoBarrasInvalido = cb !== null && !/^\d+$/.test(cb);

        const unidadeTexto = typeof unidade_medida === 'string' ? unidade_medida.trim() : '';
        const partesUnidade = unidadeTexto.split(/\s+/);
        const valorUnidade = partesUnidade.length >= 2 ? Number(partesUnidade[0].replace(',', '.')) : NaN;
        const tipoUnidade = partesUnidade.length >= 2 ? partesUnidade.slice(1).join(' ') : '';

        const unidadeInvalida =
            !unidadeTexto ||
            isNaN(valorUnidade) ||
            valorUnidade <= 0 ||
            !UNIDADES_PERMITIDAS.includes(tipoUnidade);

        const invalido =
            nomeComercialInvalido ||
            nomeGenericoInvalido ||
            codigoBarrasInvalido ||
            unidadeInvalida ||
            !validade ||
            validadeVencida ||
            isNaN(precoNumerico) ||
            precoNumerico <= 0 ||
            isNaN(qtdNumerica) ||
            qtdNumerica < 0;

        let erro = null;
        if (nomeComercialInvalido) {
            erro = "O nome comercial é obrigatório e deve conter pelo menos uma letra.";
        } else if (nomeGenericoInvalido) {
            erro = "O nome genérico deve conter pelo menos uma letra quando preenchido.";
        } else if (codigoBarrasInvalido) {
            erro = "O código de barras deve conter apenas dígitos numéricos.";
        } else if (validadeVencida) {
            erro = "A data de validade não pode ser anterior à data de hoje.";
        } else if (unidadeInvalida) {
            erro = "Informe uma quantidade válida e selecione uma unidade de medida.";
        } else if (invalido) {
            erro = "Campos obrigatórios ausentes, preço ou quantidade inválidos.";
        }

        return {
            invalido,
            erro,
            validadeVencida,
            unidadeInvalida,
            codigoBarrasInvalido,
            nomeComercialInvalido,
            nomeGenericoInvalido,
            precoNumerico,
            qtdNumerica
        };
    }

    codigoBarrasDuplicado(codigoBarras, ignorarCodigo = null) {
        const cb = this._formatarCodigoBarras(codigoBarras);
        if (!cb) return false;

        if (ignorarCodigo !== null && ignorarCodigo !== undefined) {
            const row = this.db.prepare('SELECT codigo FROM medicamentos WHERE codigo_barras = ? AND codigo != ?').get(cb, ignorarCodigo);
            return Boolean(row);
        }

        const row = this.db.prepare('SELECT codigo FROM medicamentos WHERE codigo_barras = ?').get(cb);
        return Boolean(row);
    }

    criar(dados) {
        const { precoNumerico, qtdNumerica } = this.validarDados(dados);
        const cb = this._formatarCodigoBarras(dados.codigo_barras);
        const nomeGenerico = dados.nome_generico ? dados.nome_generico.trim() : null;

        const stmt = this.db.prepare(`
            INSERT INTO medicamentos (nome_comercial, nome_generico, codigo_barras, unidade_medida, validade, preco, quantidade)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `);

        const info = stmt.run(
            dados.nome_comercial.trim(),
            nomeGenerico,
            cb,
            dados.unidade_medida.trim(),
            dados.validade,
            precoNumerico,
            qtdNumerica
        );

        return {
            codigo: info.lastInsertRowid,
            nome_comercial: dados.nome_comercial.trim(),
            nome_generico: nomeGenerico,
            codigo_barras: cb,
            unidade_medida: dados.unidade_medida.trim(),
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
        const cb = this._formatarCodigoBarras(dados.codigo_barras);
        const nomeGenerico = dados.nome_generico ? dados.nome_generico.trim() : null;

        const stmt = this.db.prepare(`
            UPDATE medicamentos
            SET nome_comercial = ?, nome_generico = ?, codigo_barras = ?, unidade_medida = ?, validade = ?, preco = ?, quantidade = ?
            WHERE codigo = ?
        `);

        const info = stmt.run(
            dados.nome_comercial.trim(),
            nomeGenerico,
            cb,
            dados.unidade_medida.trim(),
            dados.validade,
            precoNumerico,
            qtdNumerica,
            codigo
        );

        if (info.changes === 0) return null;

        return {
            codigo: Number(codigo),
            nome_comercial: dados.nome_comercial.trim(),
            nome_generico: nomeGenerico,
            codigo_barras: cb,
            unidade_medida: dados.unidade_medida.trim(),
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