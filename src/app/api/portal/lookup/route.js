import sql from '@/lib/db';
import { normalizeCpf } from '@/lib/cpf';
import { NextResponse } from 'next/server';

// POST /api/portal/lookup - Localiza colaborador ativo pelo CPF e informa se já possui senha de 4 dígitos
export async function POST(request) {
  try {
    const body = await request.json();
    const cleanCpf = normalizeCpf(body?.cpf);

    if (!cleanCpf || cleanCpf.length !== 11) {
      return NextResponse.json(
        { error: 'Informe um CPF válido com 11 dígitos.' },
        { status: 400 }
      );
    }

    const rows = await sql`
      SELECT id, nome, loja, ativo, portal_pin_hash, portal_pin_reset_requested
      FROM colaboradores
      WHERE regexp_replace(COALESCE(cpf, ''), '\D', '', 'g') = ${cleanCpf}
      LIMIT 1
    `;

    if (rows.length === 0) {
      return NextResponse.json(
        { error: 'CPF não encontrado. Verifique os dígitos ou peça ao administrativo para cadastrar seu CPF.' },
        { status: 404 }
      );
    }

    const emp = rows[0];
    if (emp.ativo === false) {
      return NextResponse.json(
        { error: 'Este cadastro está inativo. Em caso de dúvida, fale com o administrativo.' },
        { status: 403 }
      );
    }

    return NextResponse.json({
      funcionario: {
        id: emp.id,
        nome: emp.nome,
        loja: emp.loja || 'Sem unidade informada',
        has_pin: Boolean(emp.portal_pin_hash),
        pin_reset_requested: Boolean(emp.portal_pin_reset_requested),
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
