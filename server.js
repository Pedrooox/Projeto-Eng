const express = require('express');

// Importa os arquivos de rotas
const authRoutes = require('./routes/auth');
const medicamentosRoutes = require('./routes/medicamentos');
const produtosRoutes = require('./routes/produtos');
const farmaceuticosRoutes = require('./routes/farmaceuticos');
const gerentesRoutes = require('./routes/gerentes');
const clienteRoutes = require('./routes/clientes');
const coletoresRoutes = require('./routes/coletores');
const pedidosRoutes = require('./routes/pedidos');
const vendasRoutes = require('./routes/vendas');

const app = express();
app.use(express.json());
app.use(express.static('public'));

// Conecta as rotas da aplicação
app.use('/auth', authRoutes);
app.use('/medicamento', medicamentosRoutes);
app.use('/produto', produtosRoutes);
app.use('/farmaceutico', farmaceuticosRoutes);
app.use('/gerente', gerentesRoutes);
app.use('/cliente', clienteRoutes);
app.use('/coletor', coletoresRoutes);
app.use('/pedido', pedidosRoutes);
app.use('/venda', vendasRoutes);

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});