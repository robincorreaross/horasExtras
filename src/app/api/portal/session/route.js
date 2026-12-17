import sql from '@/lib/db';
import { normalizeCpf } from '@/lib/cpf';
import {
  createPortalToken,
  getPortalCookieOptions,
  PORTAL_COOKIE_NAME,
} from '@/lib/portal-auth';
import { NextResponse } from 'next/server';

// POST /api/portal/session - Confirma identidade e cria sessão do funcionário
export async function POST(request) {
  try {
    const body = await request.json();
    const cleanCpf = normalizeCpf(body?.cpf);
    const funcionarioId = body?.funcionario_id;

    if (!cleanCpf || cleanCpf.length !== 11 || !funcionarioId) {
      return NextResponse.json(
        { error: 'Dados de confirmação inválidos.' },
        { status: 400 }
      );
    }

    const rows = await sql`
      SELECT id, nome, loja, ativo
      FROM colaboradores
      WHERE id::text = ${String(funcionarioId)}
        AND regexp_replace(COALESCE(cpf, ''), '\D', '', 'g') = ${cleanCpf}
      LIMIT 1
    `;

    if (rows.length === 0 || rows[0].ativo === false) {
      return NextResponse.json(
        { error: 'Não foi possível confirmar sua identidade.' },
        { status: 401 }
      );
    }

    const emp = rows[0];
    const token = createPortalToken(emp.id);
    const response = NextResponse.json({
      success: true,
      funcionario: {
        id: emp.id,
        nome: emp.nome,
        loja: emp.loja || '',
      },
    });

    response.cookies.set(PORTAL_COOKIE_NAME, token, getPortalCookieOptions());
    return response;
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
