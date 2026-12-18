import sql from '@/lib/db';
import { normalizeCpf } from '@/lib/cpf';
import { NextResponse } from 'next/server';

// POST /api/portal/forgot-pin - Registra solicitação de redefinição de senha para o painel admin
export async function POST(request) {
  try {
    const body = await request.json();
    const cleanCpf = normalizeCpf(body?.cpf);
    const funcionarioId = body?.funcionario_id;

    if (!cleanCpf || cleanCpf.length !== 11 || !funcionarioId) {
      return NextResponse.json(
        { error: 'Dados inválidos para solicitar redefinição.' },
        { status: 400 }
      );
    }

    const updated = await sql`
      UPDATE colaboradores
      SET portal_pin_reset_requested = TRUE,
          portal_pin_reset_requested_at = NOW()
      WHERE id::text = ${String(funcionarioId)}
        AND regexp_replace(COALESCE(cpf, ''), '\D', '', 'g') = ${cleanCpf}
        AND ativo = TRUE
      RETURNING id, nome
    `;

    if (updated.length === 0) {
      return NextResponse.json(
        { error: 'Colaborador não encontrado.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Solicitação enviada ao administrativo! Assim que sua senha for redefinida, acesse novamente com seu CPF para criar uma nova senha.',
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
