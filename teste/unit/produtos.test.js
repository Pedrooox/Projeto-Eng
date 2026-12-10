process.env.DB_PATH = ':memory:';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const produtosRouter = require('../../routes/produtos');

const {
    validarCamposTextoProduto,
    validarUnidadeMedida,
    validarValidade
} = produtosRouter._helpers;

describe('Testes de Unidade - Validação de Produtos', () => {
    it('deve aceitar nome válido, categoria só com letras e código de barras numérico', () => {
        const erro = validarCamposTextoProduto('Protetor Solar FPS 50', 'Dermocosméticos', '7891020304050');
        assert.equal(erro, null);
    });

    it('deve rejeitar nome composto apenas por números', () => {
        const erro = validarCamposTextoProduto('12345', 'Higiene', null);
        assert.match(erro, /Nome inválido/i);
    });

    it('deve rejeitar categoria contendo números', () => {
        const erro = validarCamposTextoProduto('Shampoo', 'Higiene 123', null);
        assert.match(erro, /Categoria inválida/i);
    });

    it('deve rejeitar código de barras contendo letras', () => {
        const erro = validarCamposTextoProduto('Shampoo', 'Higiene', '789ABC');
        assert.match(erro, /Código de barras inválido/i);
    });

    it('deve validar unidades de medida pré-setadas com ou sem quantidade', () => {
        assert.deepEqual(validarUnidadeMedida('250 ml'), { valida: true, valor: '250 ml' });
        assert.deepEqual(validarUnidadeMedida('unidade'), { valida: true, valor: 'unidade' });
        assert.equal(validarUnidadeMedida('10 litros').valida, false);
        assert.equal(validarUnidadeMedida('-5 ml').valida, false);
    });

    it('deve aceitar validade vazia ou futura e rejeitar data passada ou formato inválido', () => {
        assert.deepEqual(validarValidade(''), { valida: true, valor: null });
        assert.deepEqual(validarValidade('2099-12-31'), { valida: true, valor: '2099-12-31' });
        assert.equal(validarValidade('2020-01-01').valida, false);
        assert.equal(validarValidade('31/12/2099').valida, false);
    });
});