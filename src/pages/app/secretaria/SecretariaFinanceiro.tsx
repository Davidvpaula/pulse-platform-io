import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supabase } from '@/integrations/supabase/client';
import { usePermission } from '@/lib/permissions/usePermission';
import { useSession } from '@/lib/session';
import { brl } from '@/lib/relatorios/utils';
import { NovaCobrancaDialog } from '@/components/financeiro/NovaCobrancaDialog';
const fmt = (value: string | null) => value ? new Date(value).toLocaleString('pt-BR') : '—';
const dateOnly = (value: string | null) => value ? value.split('-').reverse().join('/') : '—';

export default function SecretariaFinanceiro() {
  const { session } = useSession();
  const { has, loading: permissionLoading } = usePermission(['financeiro.ver','financeiro.cobrar']);
  const [area, setArea] = useState('pagamentos');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ['financeiro-colaborador',session?.user.id,area,page,has('financeiro.ver')],
    enabled: !!session && !permissionLoading && has('financeiro.ver'),
    queryFn: async ({ signal }) => {
      const request = area === 'pagamentos'
        ? supabase.from('pagamentos').select('id,valor_centavos,status,metodo,paid_at,created_at',{count:'exact'})
        : supabase.from('cobrancas_links').select('id,descricao,valor_centavos,vencimento,status,created_at',{count:'exact'});
      const { data, count, error } = await request.order('created_at',{ascending:false}).order('id').range(page*50,page*50+49).abortSignal(signal);
      if (error) throw error; return { rows: data ?? [], total: count ?? 0 };
    }, retry:false,
  });
  const rows = has('financeiro.ver') && !query.isError ? query.data?.rows ?? [] : [];
  return <div className="space-y-6">
    <PageHeader title="Financeiro" description="Histórico de pagamentos e registros internos de cobrança." actions={<div className="flex gap-2">
      <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>Atualizar</Button>
      {has('financeiro.cobrar') && <Button onClick={() => setOpen(true)}>Registrar cobrança</Button>}
    </div>} />
    <Tabs value={area} onValueChange={value => { setArea(value); setPage(0); }}>
      <TabsList><TabsTrigger value="pagamentos">Pagamentos</TabsTrigger><TabsTrigger value="links">Cobranças registradas</TabsTrigger></TabsList>
      {['pagamentos','links'].map(tab => <TabsContent key={tab} value={tab}>
        {query.isError ? <div role="alert">Não foi possível carregar o financeiro. <Button onClick={() => void query.refetch()}>Tentar novamente</Button></div> : query.isPending ? <p>Carregando…</p> :
          <div className="rounded-lg border overflow-x-auto"><table className="w-full text-sm">
            <thead><tr>{(area==='pagamentos'?['Valor','Status','Forma','Pago em','Criado em']:['Descrição','Valor','Vencimento','Status','Criado em']).map(label=><th key={label} className="p-3 text-left">{label}</th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={row.id} className="border-t">
              {'descricao' in row ? <><td className="p-3">{row.descricao}</td><td className="p-3">{brl(row.valor_centavos)}</td><td className="p-3">{dateOnly(row.vencimento)}</td><td className="p-3">{row.status}</td></> :
                <><td className="p-3">{brl(row.valor_centavos)}</td><td className="p-3">{row.status}</td><td className="p-3">{row.metodo}</td><td className="p-3">{fmt(row.paid_at)}</td></>}
              <td className="p-3">{fmt(row.created_at)}</td>
            </tr>)}</tbody>
          </table>{!rows.length && <p className="p-4">Nenhum registro nesta página.</p>}</div>}
      </TabsContent>)}
    </Tabs>
    <nav aria-label="Paginação financeira" className="flex flex-wrap items-center gap-3">
      <Button variant="outline" disabled={!page || query.isFetching} onClick={() => setPage(p=>p-1)}>Anterior</Button>
      <span>{query.data?.total ?? 0} registros · Página {page+1}</span>
      <Button variant="outline" disabled={query.isFetching || (page+1)*50 >= (query.data?.total ?? 0)} onClick={() => setPage(p=>p+1)}>Próxima</Button>
    </nav>
    <p className="text-sm text-muted-foreground">Registrar uma cobrança não gera checkout, não envia mensagens e não confirma pagamento.</p>
    {has('financeiro.cobrar') && <NovaCobrancaDialog open={open} onOpenChange={setOpen} onCreated={() => { setArea('links'); setPage(0); void query.refetch(); }} title="Registrar cobrança interna" />}
  </div>;
}
