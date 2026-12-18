import { FileDown, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { qs } from '../api';
import { useAuth } from '../auth';
import { descarregar, SelectGrupo } from '../componentes';
import { Botao, Cabecalho, Campo, Cartao, Input, Select } from '../ui';

export default function Relatorios() {
  const { pode } = useAuth();
  const [f, setF] = useState({ grupoId: '', estado: '', de: '', ate: '' });
  const params = qs(f);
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
              <option value="">Com dívida</option>
              <option value="EM_ATRASO">Em atraso</option>
              <option value="LIQUIDADA">Liquidados</option>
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
          <Botao variante="secundario" onClick={() => descarregar(`/relatorios/devedores/xlsx${params}`)}>
            <FileSpreadsheet className="size-4" /> Baixar Excel
          </Botao>
          <Botao onClick={() => descarregar(`/relatorios/devedores/pdf${params}`)}>
            <FileDown className="size-4" /> Baixar PDF
          </Botao>
        </div>
      </Cartao>
    </div>
  );
}
