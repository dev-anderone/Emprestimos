import { useQuery } from '@tanstack/react-query';
import { FileDown, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, type DevedorFicha } from '../api';
import { useAuth } from '../auth';
import { descarregar, ListaEmprestimos } from '../componentes';
import { dataHora, mt, pct } from '../fmt';
import { Badge, Botao, Cabecalho, Campo, Carregando, Cartao, Erro, Input, Kpi, Linha, Modal } from '../ui';
import { FormDevedor } from './Devedores';

export default function Devedor() {
  const { id } = useParams();
  const { pode } = useAuth();
  const nav = useNavigate();
  const [editar, setEditar] = useState(false);
  const [pdf, setPdf] = useState(false);
  const [periodo, setPeriodo] = useState({ de: '', ate: '' });
  const q = useQuery({ queryKey: ['devedor', id], queryFn: () => api.get<DevedorFicha>(`/devedores/${id}`) });
  if (q.isLoading) return <Carregando />;
  if (q.error) return <Erro erro={q.error} />;
  const d = q.data!;
  return (
    <div>
      <Cabecalho
        titulo={d.nomeCompleto}
        sub={
          <>
            {d.grupo?.nome ?? 'Sem grupo'}
            {!d.lembretesActivos && (
              <>
                {' '}
                · <Badge>lembretes desligados</Badge>
              </>
            )}
          </>
        }
      >
        {pode('PDF_DESCARREGAR') && (
          <Botao variante="secundario" onClick={() => setPdf(true)}>
            <FileDown className="size-4" /> Histórico PDF
          </Botao>
        )}
        {pode('DEVEDORES_GERIR') && (
          <Botao variante="secundario" onClick={() => setEditar(true)}>
            <Pencil className="size-4" /> Editar
          </Botao>
        )}
        {pode('EMPRESTIMOS_CRIAR') && (
          <Botao onClick={() => nav(`/emprestimos/novo?devedorId=${d.id}`)}>
            <Plus className="size-4" /> Novo empréstimo
          </Botao>
        )}
      </Cabecalho>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="Emprestado" valor={mt(d.totais.emprestado)} />
        <Kpi rotulo="Pago" valor={mt(d.totais.pago)} />
        <Kpi rotulo="Juros + multas" valor={mt(d.totais.juros + d.totais.multas)} />
        <Kpi rotulo="Saldo em dívida" valor={mt(d.totais.saldo)} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_20rem]">
        <Cartao titulo={`Empréstimos (${d.emprestimos.length})`} semPadding>
          <ListaEmprestimos itens={d.emprestimos} mostrarDevedor={false} />
        </Cartao>
        <Cartao titulo="Dados">
          <Linha rotulo="Documento" valor={d.documentoIdentificacao ?? '—'} />
          <Linha rotulo="Telefone" valor={d.telefone ?? '—'} />
          <Linha rotulo="Email" valor={d.email ?? '—'} />
          <Linha rotulo="Morada" valor={d.morada ?? '—'} />
          <Linha rotulo="Taxa de juro" valor={d.taxaJuroIndividual != null ? pct(d.taxaJuroIndividual, 4) : 'Da empresa'} />
          <Linha rotulo="Registado por" valor={d.criadoPor} />
          <Linha rotulo="Em" valor={dataHora(d.criadoEm)} />
          {d.observacoes && <p className="mt-2 whitespace-pre-line border-t border-border pt-2 text-sm text-muted-foreground">{d.observacoes}</p>}
        </Cartao>
      </div>

      <Modal aberto={editar} fechar={() => setEditar(false)} titulo="Editar devedor">
        <FormDevedor inicial={d} depois={() => setEditar(false)} />
      </Modal>
      <Modal aberto={pdf} fechar={() => setPdf(false)} titulo="Histórico do devedor (PDF)">
        <p className="mb-3 text-sm text-muted-foreground">Deixe as datas vazias para incluir todo o histórico.</p>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="De">
            <Input type="date" value={periodo.de} onChange={(e) => setPeriodo({ ...periodo, de: e.target.value })} />
          </Campo>
          <Campo rotulo="Até">
            <Input type="date" value={periodo.ate} onChange={(e) => setPeriodo({ ...periodo, ate: e.target.value })} />
          </Campo>
        </div>
        <div className="mt-4 flex justify-end">
          <Botao
            onClick={() => {
              const p = new URLSearchParams(Object.entries(periodo).filter(([, v]) => v));
              descarregar(`/devedores/${d.id}/pdf${p.size ? `?${p}` : ''}`);
              setPdf(false);
            }}
          >
            <FileDown className="size-4" /> Gerar PDF
          </Botao>
        </div>
      </Modal>
    </div>
  );
}
