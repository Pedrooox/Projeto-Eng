process.env.DB_PATH = ':memory:';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const clientesRouter = require('../../routes/clientes');

const { validarCliente } = clientesRouter._helpers;

describe('Testes de Unidade - Validação de Clientes', () => {
    it('deve aceitar um cliente válido e limpar máscara de CPF e telefone', () => {
        const res = validarCliente({
            cpf: '529.982.247-25',
            nome: '  Maria   da Silva  ',
            email: 'maria@email.com',
            telefone: '(44) 99999-8888',
            exigirCpf: true
        });

        assert.equal(res.erro, undefined);
        assert.equal(res.cpfLimpo, '52998224725');
        assert.equal(res.nomeLimpo, 'Maria da Silva');
        assert.equal(res.teleLimpo, '44999998888');
    });

    it('deve rejeitar CPF com todos os dígitos iguais', () => {
        const res = validarCliente({
            cpf: '11111111111',
            nome: 'Maria Silva',
            email: 'maria@email.com',
            telefone: '44999998888'
        });

        assert.match(res.erro, /CPF/i);
    });

    it('deve rejeitar nome contendo números', () => {
        const res = validarCliente({
            cpf: '52998224725',
            nome: 'Maria 123',
            email: 'maria@email.com',
            telefone: '44999998888'
        });

        assert.match(res.erro, /Nome/i);
    });

    it('deve rejeitar telefone com menos de 11 dígitos', () => {
        const res = validarCliente({
            cpf: '52998224725',
            nome: 'Maria Silva',
            email: 'maria@email.com',
            telefone: '449999888'
        });

        assert.match(res.erro, /Telefone/i);
    });
});