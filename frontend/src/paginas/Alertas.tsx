import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, type Emprestimo } from '../api';
import { ListaEmprestimos } from '../componentes';
import { mt } from '../fmt';
import { Cabecalho, Carregando, Cartao, Erro, Select } from '../ui';

export default function Alertas() {
  const [dias, setDias] = useState(7);
  // ?ver=atraso ou ?ver=vencer mostra só essa parte (é assim que os cards do Painel abrem).
  const [sp, setSp] = useSearchParams();
  const ver = sp.get('ver') ?? '';
  const q = useQuery({
    queryKey: ['alertas', dias],
    queryFn: () => api.get<{ hoje: string; emAtraso: Emprestimo[]; aVencer: Emprestimo[] }>(`/alertas?dias=${dias}`),
  });
  const soma = (l: Emprestimo[]) => l.reduce((s, e) => s + e.saldo, 0);
  return (
    <div>
      <Cabecalho titulo="Alertas">
        <Select value={ver} onChange={(e) => setSp(e.target.value ? { ver: e.target.value } : {}, { replace: true })} className="sm:w-52">
          <option value="">Em atraso e a vencer</option>
          <option value="atraso">Só em atraso</option>
          <option value="vencer">Só a vencer</option>
        </Select>
        <Select value={dias} onChange={(e) => setDias(Number(e.target.value))} className="sm:w-44">
          {[3, 7, 15, 30].map((d) => (
            <option key={d} value={d}>
              Próximos {d} dias
            </option>
          ))}
        </Select>
      </Cabecalho>
      {q.isLoading ? (
        <Carregando />
      ) : q.error ? (
        <Erro erro={q.error} />
      ) : (
        <div className="space-y-5">
          {ver !== 'vencer' && (
            <Cartao titulo={`Em atraso · ${q.data!.emAtraso.length} · ${mt(soma(q.data!.emAtraso))}`} semPadding>
              <ListaEmprestimos itens={q.data!.emAtraso} extra="atraso" />
            </Cartao>
          )}
          {ver !== 'atraso' && (
            <Cartao titulo={`A vencer · ${q.data!.aVencer.length} · ${mt(soma(q.data!.aVencer))}`} semPadding>
              <ListaEmprestimos itens={q.data!.aVencer} extra="restantes" />
            </Cartao>
          )}
        </div>
      )}
    </div>
  );
}
