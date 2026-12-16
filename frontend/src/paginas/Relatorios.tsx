import { FileDown, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { qs } from '../api';
import { useAuth } from '../auth';
import { descarregar, SelectGrupo } from '../componentes';
import { Botao, Cabecalho, Campo, Cartao, Input, Select } from '../ui';

export default function Relatorios() {
  const { pode } = useAuth();
  const [f, setF] = useState({ grupoId: '', estado: '', de: '', ate: '' });
  const params = qs({ ...f, estado: f.estado === 'abertos' ? 'ACTIVA,PARCIALMENTE_PAGA,EM_ATRASO,RENEGOCIADA' : f.estado });
  if (!pode('PDF_DESCARREGAR')) return <Cabecalho titulo="Relatórios" sub="Não tem permissão para descarregar relatórios." />;
  return (
    <div className="mx-auto max-w-3xl">
      <Cabecalho titulo="Relatórios" />
      <Cartao titulo="Lista de devedores">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Grupo">
            <SelectGrupo valor={f.grupoId} mudar={(v) => setF({ ...f, grupoId: v })} />
          </Campo>
          <Campo rotulo="Situação">
            <Select value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })}>
              <option value="">Todos os devedores</option>
              <option value="abertos">Com dívida em aberto</option>
              <option value="EM_ATRASO">Em atraso</option>
              <option value="LIQUIDADA">Só liquidados</option>
            </Select>
          </Campo>
          <Campo rotulo="Empréstimos de">
            <Input type="date" value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} />
          </Campo>
          <Campo rotulo="até">
            <Input type="date" value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} />
          </Campo>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Botao variante="secundario" onClick={() => descarregar(`/relatorios/devedores/csv${params}`)}>
            <FileSpreadsheet className="size-4" /> Exportar Excel (CSV)
          </Botao>
          <Botao onClick={() => descarregar(`/relatorios/devedores/pdf${params}`)}>
            <FileDown className="size-4" /> Gerar PDF
          </Botao>
        </div>
      </Cartao>
    </div>
  );
}
