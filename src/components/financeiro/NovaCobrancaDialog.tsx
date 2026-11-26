import { useEffect, useState, useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { usePermission } from '@/lib/permissions/usePermission';
import { useSession } from '@/lib/session';
import { toast } from 'sonner';
import { validarCobranca } from '@/lib/validation/cobranca';

interface Props { open: boolean; onOpenChange: (open: boolean) => void; onCreated: () => void; title?: string }
export function NovaCobrancaDialog({ open, onOpenChange, onCreated, title = 'Registrar cobrança interna' }: Props) {
  const { session } = useSession();
  const { has } = usePermission(['financeiro.ver','financeiro.cobrar','pacientes.ver']);
  const formId = useId();
  const [descricao,setDescricao] = useState('');
  const [valor,setValor] = useState('');
  const [vencimento,setVencimento] = useState('');
  const [pacienteId,setPacienteId] = useState('');
  const [observacao,setObservacao] = useState('');
  const [busca,setBusca] = useState('');
  const [termo,setTermo] = useState('');
  const [requestId,setRequestId] = useState(() => crypto.randomUUID());
  const [submitting,setSubmitting] = useState(false);
  useEffect(() => { if(open) { setDescricao('');setValor('');setVencimento('');setPacienteId('');setObservacao('');setBusca('');setRequestId(crypto.randomUUID()); } },[open]);
  useEffect(() => { const timer = setTimeout(()=>setTermo(busca.trim()),250); return ()=>clearTimeout(timer); },[busca]);
  const patients = useQuery({
    queryKey:['cobranca-pacientes',session?.user.id,termo,has('pacientes.ver')],
    enabled:open && !!session && has('pacientes.ver'),
    queryFn:async ({signal}) => {
      const {data,error}=await supabase.rpc('colaborador_listar_pacientes',{_busca:termo,_offset:0}).abortSignal(signal);
      if(error)throw error;return data as unknown as {total:number;pacientes:{id:string;nome_completo:string}[]};
    },retry:false,
  });
  async function criar() {
    if(submitting || !has('financeiro.ver') || !has('financeiro.cobrar')) return;
    const result=validarCobranca({descricao,valor,vencimento,observacao,paciente_id:pacienteId,empresa_id:''});
    if(result.ok === false){toast.error(result.erro);return;}
    setSubmitting(true);
    try {
      const {error}=await supabase.rpc('colaborador_registrar_cobranca',{
        _id:requestId,_descricao:descricao.trim(),_valor_centavos:result.valor_centavos,_vencimento:vencimento || null,
        _paciente_id:pacienteId || null,_observacao:observacao.trim() || null,
      });
      if(error)throw error;
      toast.success('Cobrança registrada');onOpenChange(false);onCreated();
    }catch(error){toast.error((error as {message?:string})?.message || 'Não foi possível registrar a cobrança.');}
    finally{setSubmitting(false);}
  }
  return <Dialog open={open} onOpenChange={value=>{if(!submitting)onOpenChange(value);}}><DialogContent>
    <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>Registro interno, sem envio de mensagens, checkout ou confirmação de pagamento.</DialogDescription></DialogHeader>
    <form id={formId} className="space-y-3" onSubmit={event=>{event.preventDefault();void criar();}}>
      <label className="block">Descrição<Input required maxLength={200} value={descricao} onChange={e=>setDescricao(e.target.value)} /></label>
      <label className="block">Valor (R$)<Input required inputMode="decimal" placeholder="150,00" value={valor} onChange={e=>setValor(e.target.value)} /></label>
      <label className="block">Vencimento<Input type="date" value={vencimento} onChange={e=>setVencimento(e.target.value)} /></label>
      {has('pacientes.ver') && <div className="space-y-2">
        <label className="block">Buscar paciente<Input value={busca} maxLength={200} onChange={e=>{setBusca(e.target.value);setPacienteId('');}} /></label>
        {patients.isError ? <div role="alert">Falha ao buscar pacientes. <Button type="button" variant="outline" onClick={()=>void patients.refetch()}>Tentar novamente</Button></div> :
          <label className="block">Paciente (opcional)<select className="w-full rounded border bg-background p-2" value={pacienteId} onChange={e=>setPacienteId(e.target.value)}>
            <option value="">Sem vínculo com paciente</option>
            {patients.data?.pacientes.map(p=><option key={p.id} value={p.id}>{p.nome_completo || p.id}</option>)}
          </select></label>}
        <p className="text-xs text-muted-foreground">Busca em todos os cadastros; até 50 resultados por busca.</p>
      </div>}
      <label className="block">Observação<Textarea maxLength={500} value={observacao} onChange={e=>setObservacao(e.target.value)} /></label>
    </form>
    <DialogFooter><Button type="button" variant="outline" disabled={submitting} onClick={()=>onOpenChange(false)}>Cancelar</Button>
      <Button form={formId} type="submit" disabled={submitting || !has('financeiro.ver') || !has('financeiro.cobrar')}>{submitting?'Registrando…':'Registrar cobrança'}</Button>
    </DialogFooter>
  </DialogContent></Dialog>;
}
