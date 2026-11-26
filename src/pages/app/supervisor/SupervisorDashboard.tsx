import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users, Activity, ListTodo, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/StatCard';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useSession } from '@/lib/session';
import { usePermission } from '@/lib/permissions/usePermission';

type Overview = { total: number; online: number; pendentes: number; encerradas: number; sem_responsavel: number;
  equipe: { id: string; nome_completo: string; funcao_interna: string; status_conta: string; presenca: string; pendentes: number; encerradas: number }[] };
export default function SupervisorDashboard() {
  const { session } = useSession();
  const { has, loading } = usePermission('supervisor.fila_geral');
  const [page, setPage] = useState(0);
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setClock(new Date()), 30000); return () => clearInterval(timer); }, []);
  const inicio = new Date(clock.getFullYear(),clock.getMonth(),clock.getDate()).toISOString();
  const fim = new Date(clock.getFullYear(),clock.getMonth(),clock.getDate()+1).toISOString();
  const query = useQuery({
    queryKey: ['supervisao',session?.user.id,inicio,page,has('supervisor.fila_geral')],
    enabled: !!session && !loading && has('supervisor.fila_geral'),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('colaborador_supervisao',{ _inicio:inicio,_fim:fim,_pagina:page }).abortSignal(signal);
      if (error) throw error; return data as unknown as Overview;
    }, refetchInterval:30000, retry:false,
  });
  const data = has('supervisor.fila_geral') && !query.isError ? query.data : undefined;
  return <div className="space-y-6">
    <PageHeader title="Visão da supervisão" description="Equipe cadastrada e conversas atribuídas. Atualização a cada 30 segundos." actions={<Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw className="mr-2 h-4 w-4" />Atualizar</Button>} />
    {query.isError ? <div role="alert">Não foi possível carregar a supervisão. <Button onClick={() => void query.refetch()}>Tentar novamente</Button></div> : !data ? <p>Carregando supervisão…</p> : <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Encerradas hoje" value={String(data.encerradas)} icon={Activity} hint="Conversas da equipe atual" />
        <StatCard label="Conversas pendentes" value={String(data.pendentes)} icon={ListTodo} hint="Atribuídas à equipe" />
        <StatCard label="Sem responsável" value={String(data.sem_responsavel)} icon={ListTodo} hint="Conversas ainda abertas" />
        <StatCard label="Equipe online" value={String(data.online)} icon={Users} hint="Presença registrada nos últimos 90 segundos" />
      </div>
      <div className="card-elevated overflow-x-auto p-4"><table className="w-full text-sm">
        <thead><tr>{['Pessoa','Função','Conta','Presença','Encerradas hoje','Pendentes'].map(label => <th key={label} className="p-2 text-left">{label}</th>)}</tr></thead>
        <tbody>{data.equipe.map(person => <tr key={person.id} className="border-t">
          <td className="p-2">{person.nome_completo}</td><td className="p-2">{person.funcao_interna}</td>
          <td className="p-2">{person.status_conta}</td><td className="p-2">{person.presenca}</td>
          <td className="p-2">{person.encerradas}</td><td className="p-2">{person.pendentes}</td>
        </tr>)}</tbody>
      </table>{!data.equipe.length && <p className="p-4">Nenhum colaborador nesta página.</p>}</div>
      <p className="text-sm text-muted-foreground">Indicadores usam o responsável atual de cada conversa. “Offline” inclui ausência de sinal recente; não representa suspensão da conta.</p>
      <nav aria-label="Paginação da equipe" className="flex flex-wrap items-center gap-3">
        <Button variant="outline" disabled={!page} onClick={() => setPage(p => p-1)}>Anterior</Button>
        <span>{data.total} colaboradores · Página {page+1}</span>
        <Button variant="outline" disabled={(page+1)*50>=data.total} onClick={() => setPage(p => p+1)}>Próxima</Button>
      </nav>
    </>}
  </div>;
}
