import sql from '@/lib/db';
import {
  attachRefreshedPortalCookie,
  clearPortalCookie,
  getPortalSession,
  isAllowedPortalMovementType,
  isDateInCurrentBrazilMonth,
} from '@/lib/portal-auth';
import { NextResponse } from 'next/server';

// POST /api/portal/movimentacoes - Lançar hora extra (50% ou 100%) no mês atual
export async function POST(request) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return clearPortalCookie(
        NextResponse.json({ error: 'Sessão expirada. Faça login novamente.' }, { status: 401 })
      );
    }

    const body = await request.json();
    const { data_registro, tipo, horas } = body || {};

    if (!isAllowedPortalMovementType(tipo)) {
      return NextResponse.json(
        { error: 'Você só pode lançar horas extras 50% ou 100%.' },
        { status: 403 }
      );
    }

    if (!data_registro || !isDateInCurrentBrazilMonth(data_registro)) {
      return NextResponse.json(
        { error: 'Só é permitido lançar horas extras com data dentro do mês atual.' },
        { status: 400 }
      );
    }

    const numHoras = parseFloat(String(horas).replace(',', '.'));
    if (isNaN(numHoras) || numHoras <= 0 || numHoras > 24) {
      return NextResponse.json(
        { error: 'Informe uma quantidade de horas válida (entre 0,5 e 24 horas).' },
        { status: 400 }
      );
    }

    const result = await sql`
      INSERT INTO movimentacoes_he (funcionario_id, data_registro, tipo, horas_debito_credito)
      VALUES (${session.id}, ${data_registro}, ${tipo}, ${Math.abs(numHoras)})
      RETURNING *
    `;

    return attachRefreshedPortalCookie(
      NextResponse.json(result[0], { status: 201 }),
      session.id
    );
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
