CREATE OR REPLACE FUNCTION public.colaborador_supervisao(_inicio timestamptz,_fim timestamptz,_pagina integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE resultado jsonb;
BEGIN
  IF NOT colaborador_operacional_ativo() OR NOT has_permission(auth.uid(),'supervisor.fila_geral') THEN RAISE EXCEPTION 'Sem permissão para supervisão' USING ERRCODE='42501'; END IF;
  IF _inicio IS NULL OR _fim IS NULL OR _fim<=_inicio OR _fim-_inicio>interval '26 hours' OR _pagina IS NULL OR _pagina<0 OR _pagina>1000000 THEN RAISE EXCEPTION 'Período ou página inválidos'; END IF;
  WITH equipe AS MATERIALIZED (
    SELECT c.id,c.nome_completo,c.funcao_interna,c.status_conta,
      CASE WHEN c.status_conta='ativo' AND p.last_seen_at>now()-interval '90 seconds' THEN p.status::text ELSE 'offline' END AS presenca,
      (SELECT count(*) FROM conversations v WHERE v.assigned_to=c.user_id AND v.status NOT IN ('fechada','arquivada')) AS pendentes,
      (SELECT count(*) FROM conversations v WHERE v.assigned_to=c.user_id AND v.status='fechada' AND v.closed_at>=_inicio AND v.closed_at<_fim) AS encerradas
    FROM colaboradores c LEFT JOIN attendant_presence p ON p.user_id=c.user_id WHERE c.removido_em IS NULL
  ), pagina AS (SELECT * FROM equipe ORDER BY nome_completo,id LIMIT 50 OFFSET (_pagina::bigint*50))
  SELECT jsonb_build_object('total',(SELECT count(*) FROM equipe),'online',(SELECT count(*) FROM equipe WHERE presenca='online'),
    'pendentes',(SELECT coalesce(sum(pendentes),0) FROM equipe),'encerradas',(SELECT coalesce(sum(encerradas),0) FROM equipe),
    'sem_responsavel',(SELECT count(*) FROM conversations WHERE assigned_to IS NULL AND status NOT IN ('fechada','arquivada')),
    'equipe',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY nome_completo,id) FROM pagina p),'[]'::jsonb)) INTO resultado;
  RETURN resultado;
END;
$$;
REVOKE ALL ON FUNCTION public.colaborador_supervisao(timestamptz,timestamptz,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.colaborador_supervisao(timestamptz,timestamptz,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.colaborador_registrar_cobranca(_id uuid,_descricao text,_valor_centavos integer,_vencimento date DEFAULT NULL,_paciente_id uuid DEFAULT NULL,_observacao text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE registro public.cobrancas_links;
BEGIN
  IF NOT colaborador_operacional_ativo() OR NOT has_permission(auth.uid(),'financeiro.ver') OR NOT has_permission(auth.uid(),'financeiro.cobrar') THEN RAISE EXCEPTION 'Sem permissão para registrar cobrança' USING ERRCODE='42501'; END IF;
  IF _id IS NULL OR _descricao IS NULL OR length(trim(_descricao)) NOT BETWEEN 3 AND 200 OR _valor_centavos IS NULL OR _valor_centavos<=0 OR _valor_centavos>100000000 OR length(coalesce(_observacao,''))>500 THEN RAISE EXCEPTION 'Dados de cobrança inválidos'; END IF;
  IF _vencimento IS NOT NULL AND _vencimento<(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'Vencimento no passado'; END IF;
  IF _paciente_id IS NOT NULL AND (NOT has_permission(auth.uid(),'pacientes.ver') OR NOT EXISTS(SELECT 1 FROM pacientes WHERE id=_paciente_id)) THEN RAISE EXCEPTION 'Paciente indisponível ou sem permissão'; END IF;
  INSERT INTO cobrancas_links(id,descricao,valor_centavos,vencimento,paciente_id,observacao,status,created_by)
    VALUES(_id,trim(_descricao),_valor_centavos,_vencimento,_paciente_id,nullif(trim(_observacao),''),'ativo',auth.uid()) ON CONFLICT(id) DO NOTHING;
  SELECT * INTO registro FROM cobrancas_links WHERE id=_id;
  IF registro.created_by IS DISTINCT FROM auth.uid() OR
    (registro.descricao,registro.valor_centavos,registro.vencimento,registro.paciente_id,registro.observacao)
      IS DISTINCT FROM (trim(_descricao),_valor_centavos,_vencimento,_paciente_id,nullif(trim(_observacao),''))
  THEN RAISE EXCEPTION 'Identificador já utilizado com outros dados'; END IF;
  RETURN registro.id;
END;
$$;
REVOKE ALL ON FUNCTION public.colaborador_registrar_cobranca(uuid,text,integer,date,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.colaborador_registrar_cobranca(uuid,text,integer,date,uuid,text) TO authenticated;
DROP POLICY IF EXISTS "Staff cria links com permissao" ON public.cobrancas_links;
