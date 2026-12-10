process.env.DB_PATH = ':memory:';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const farmaceuticosRouter = require('../../routes/farmaceuticos');

const {
    validarNome,
    validarCPF,
    validarTelefone,
    gerarEmailProfissional,
    validarDadosFarmaceutico
} = farmaceuticosRouter._helpers;

describe('Testes de Unidade - Regras de Farmacêuticos', () => {
    it('deve validar CPF corretamente (válido vs inválido)', () => {
        assert.equal(validarCPF('52998224725'), true);
        assert.equal(validarCPF('529.982.247-25'), true);
        assert.equal(validarCPF('11111111111'), false);
        assert.equal(validarCPF('52998224720'), false);
    });

    it('deve validar telefone celular com DDD válido e nono dígito 9', () => {
        assert.equal(validarTelefone('44999998888'), true);
        assert.equal(validarTelefone('(44) 99999-8888'), true);
        assert.equal(validarTelefone('44899998888'), false); // sem 9
        assert.equal(validarTelefone('00999998888'), false); // DDD inválido
    });

    it('deve validar nome contendo apenas letras e espaços', () => {
        assert.equal(validarNome('Ana Paula Souza'), true);
        assert.equal(validarNome('Ana 2'), false);
        assert.equal(validarNome('A'), false);
    });

    it('deve gerar e-mail profissional removendo acentos', () => {
        assert.equal(gerarEmailProfissional('João Carlos Gonçalves'), 'joao.goncalves@farmacia.com');
        assert.equal(gerarEmailProfissional('Ana'), 'ana@farmacia.com');
    });

    it('deve rejeitar cadastro de farmacêutico com senha menor que 4 caracteres', () => {
        const erro = validarDadosFarmaceutico({
            nome_completo: 'Ana Paula Souza',
            cpf: '52998224725',
            crf: 'CRF-PR 12345',
            telefone: '44999998888',
            senha: '123'
        }, true);

        assert.match(erro, /senha/i);
    });
});