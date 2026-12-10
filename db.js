const Database = require('better-sqlite3');

class DatabaseSingleton {
    constructor() {
        if (DatabaseSingleton.instance) {
            return DatabaseSingleton.instance;
        }

        this.db = new Database(process.env.DB_PATH || 'database.sqlite');
        this._initSchema();
        DatabaseSingleton.instance = this;
    }

    _initSchema() {
        // Criação da tabela de medicamentos para o projeto
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS medicamentos (
                codigo INTEGER PRIMARY KEY AUTOINCREMENT,
                nome_comercial TEXT NOT NULL,
                nome_generico TEXT,
                codigo_barras TEXT UNIQUE,
                unidade_medida TEXT,
                validade TEXT,
                preco REAL NOT NULL,
                quantidade INTEGER NOT NULL DEFAULT 0
            );
        `);

        // Garante coluna e unicidade de codigo_barras em bases SQLite já existentes
        try {
            this.db.exec(`ALTER TABLE medicamentos ADD COLUMN codigo_barras TEXT;`);
        } catch (_) {
            // Coluna já existe
        }

        try {
            this.db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_medicamentos_codigo_barras ON medicamentos(codigo_barras) WHERE codigo_barras IS NOT NULL;`);
        } catch (_) {
            // Índice já existe ou há duplicata antiga
        }

        // Criação da tabela de produtos (não-medicamentos: higiene, cosméticos, perfumaria, etc.)
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS produtos (
                codigo INTEGER PRIMARY KEY AUTOINCREMENT,
                nome TEXT NOT NULL,
                categoria TEXT NOT NULL,
                marca TEXT,
                codigo_barras TEXT UNIQUE,
                unidade_medida TEXT,
                validade TEXT,
                preco REAL NOT NULL,
                quantidade INTEGER NOT NULL DEFAULT 0
            );
        `);

        // Garante coluna validade em bases SQLite já existentes
        try {
            this.db.exec(`ALTER TABLE produtos ADD COLUMN validade TEXT;`);
        } catch (_) {
            // Coluna já existe
        }

        // Criação da tabela de farmacêuticos
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS farmaceuticos (
                codigo INTEGER PRIMARY KEY AUTOINCREMENT,
                nome_completo TEXT NOT NULL,
                cpf TEXT NOT NULL UNIQUE,
                data_nascimento TEXT NOT NULL,
                crf TEXT NOT NULL UNIQUE,
                senha TEXT NOT NULL,
                email TEXT UNIQUE,
                telefone TEXT,
                status TEXT NOT NULL DEFAULT 'ativo',
                motivo_exclusao TEXT,
                data_cadastro DATETIME DEFAULT (datetime('now', '-3 hours'))
            );
        `);

        // Criação da tabela de gerentes
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS gerente (
                Codigo INTEGER PRIMARY KEY AUTOINCREMENT,
                Cpf TEXT NOT NULL UNIQUE,
                Nome TEXT NOT NULL,
                Email TEXT,
                Telefone TEXT NOT NULL,
                Senha TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'ativo',
                data_cadastro DATETIME DEFAULT (datetime('now', '-3 hours'))
            );
        `);

        // Criação da tabela de clientes
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS cliente (
                Codigo INTEGER PRIMARY KEY AUTOINCREMENT,
                Cpf TEXT NOT NULL UNIQUE,
                Nome TEXT,
                Email TEXT NOT NULL,
                Telefone TEXT,
                status TEXT NOT NULL DEFAULT 'ativo',
                data_cadastro DATETIME DEFAULT (datetime('now', '-3 hours'))
            );
        `);

        // Criação da tabela de coletores
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS coletores (
                codigo INTEGER PRIMARY KEY AUTOINCREMENT,
                nome_completo TEXT NOT NULL,
                cpf TEXT NOT NULL UNIQUE,
                telefone TEXT NOT NULL UNIQUE,
                senha TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'ativo',
                data_cadastro DATETIME DEFAULT (datetime('now', '-3 hours'))
            );
        `);

        // Criação da tabela de pedidos de abastecimento
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS pedidos (
                codigo INTEGER PRIMARY KEY AUTOINCREMENT,
                fornecedor TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pendente', -- 'pendente', 'recebido', 'cancelado'
                data_pedido DATETIME DEFAULT (datetime('now', '-3 hours'))
            );
        `);

        // Criação da tabela de itens do pedido
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS pedido_itens (
                codigo INTEGER PRIMARY KEY AUTOINCREMENT,
                pedido_codigo INTEGER NOT NULL,
                tipo_item TEXT NOT NULL, -- 'medicamento' ou 'produto'
                item_codigo INTEGER NOT NULL,
                quantidade INTEGER NOT NULL,
                FOREIGN KEY (pedido_codigo) REFERENCES pedidos(codigo) ON DELETE CASCADE
            );
        `);

        // Criação das tabelas de vendas e itens_venda
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS vendas (
                codigo INTEGER PRIMARY KEY AUTOINCREMENT,
                cliente_codigo INTEGER,
                cliente_cpf TEXT,
                subtotal REAL NOT NULL,
                desconto REAL NOT NULL DEFAULT 0,
                valor_total REAL NOT NULL,
                data_venda DATETIME DEFAULT (datetime('now', '-3 hours')),
                FOREIGN KEY (cliente_codigo) REFERENCES cliente(Codigo)
            );

            CREATE TABLE IF NOT EXISTS itens_venda (
                codigo INTEGER PRIMARY KEY AUTOINCREMENT,
                venda_codigo INTEGER NOT NULL,
                tipo_item TEXT NOT NULL,
                item_codigo INTEGER NOT NULL,
                nome_item TEXT NOT NULL,
                quantidade INTEGER NOT NULL,
                preco_unitario REAL NOT NULL,
                subtotal REAL NOT NULL,
                FOREIGN KEY (venda_codigo) REFERENCES vendas(codigo)
            );
        `);
    }

    getConnection() {
        return this.db;
    }
}

const singleton = new DatabaseSingleton();

// Exporta a instância do Singleton com acesso direto ao db (retrocompatível com as outras rotas)
// e também permite chamar db.getConnection()
singleton.db.getConnection = () => singleton.getConnection();
singleton.db.getInstance = () => singleton;

module.exports = singleton.db;