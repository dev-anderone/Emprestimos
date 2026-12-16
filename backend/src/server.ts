import { criarApp } from './app.js';
import { config } from './config.js';
import { iniciarTarefas } from './tarefas.js';

criarApp().listen(config.port, () => {
  console.log(`SGCD API a correr em http://localhost:${config.port}`);
  if (process.env.DESACTIVAR_TAREFAS !== '1') iniciarTarefas();
});
