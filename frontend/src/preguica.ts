import { lazy, type ComponentType } from 'react';

/**
 * `lazy` que sobrevive a uma actualização do sistema: depois de recompilar, os ficheiros
 * antigos deixam de existir e uma página já aberta falhava ao pedir o seu bloco (ecrã em
 * branco). Aqui, se o bloco não carregar, a página recarrega uma vez para ir buscar a versão nova.
 */
export function preguica<T extends ComponentType<any>>(importar: () => Promise<{ default: T }>) {
  return lazy(() =>
    importar().then(
      (m) => {
        sessionStorage.removeItem('sgcd:recarregou');
        return m;
      },
      (erro) => {
        if (sessionStorage.getItem('sgcd:recarregou')) throw erro;
        sessionStorage.setItem('sgcd:recarregou', '1');
        window.location.reload();
        return new Promise<{ default: T }>(() => {}); // fica à espera do recarregamento
      },
    ),
  );
}
