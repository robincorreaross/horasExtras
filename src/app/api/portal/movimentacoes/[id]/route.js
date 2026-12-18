import sql from '@/lib/db';
import {
  attachRefreshedPortalCookie,
  clearPortalCookie,
  getPortalSession,
  isAllowedPortalMovementType,
  isDateInCurrentBrazilMonth,
} from '@/lib/portal-auth';
import { NextResponse } from 'next/server';

// PUT /api/portal/movimentacoes/[id] - Editar hora extra (50% ou 100%) do próprio funcionário no mês atual
export async function PUT(request, { params }) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return clearPortalCookie(
        NextResponse.json({ error: 'Sessão expirada. Faça login novamente.' }, { status: 401 })
      );
    }

    const { id } = await params;

    const existing = await sql`
      SELECT * FROM movimentacoes_he
      WHERE id = ${id} AND funcionario_id = ${session.id}
      LIMIT 1
    `;

    if (existing.length === 0) {
      return NextResponse.json({ error: 'Lançamento não encontrado.' }, { status: 404 });
    }

    const mov = existing[0];
    if (!isAllowedPortalMovementType(mov.tipo)) {
      return NextResponse.json(
        { error: 'Apenas horas extras (50% e 100%) podem ser alteradas pelo funcionário.' },
        { status: 403 }
      );
    }

    if (!isDateInCurrentBrazilMonth(mov.data_registro)) {
      return NextResponse.json(
        { error: 'Lançamentos de meses anteriores não podem ser alterados.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { data_registro, tipo, horas } = body || {};

    if (!isAllowedPortalMovementType(tipo)) {
      return NextResponse.json(
        { error: 'Tipo inválido. Escolha Extra 50% ou Extra 100%.' },
        { status: 400 }
      );
    }

    if (!data_registro || !isDateInCurrentBrazilMonth(data_registro)) {
      return NextResponse.json(
        { error: 'A data deve estar dentro do mês atual.' },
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

    const updated = await sql`
      UPDATE movimentacoes_he
      SET data_registro = ${data_registro},
          tipo = ${tipo},
          horas_debito_credito = ${Math.abs(numHoras)}
      WHERE id = ${id} AND funcionario_id = ${session.id}
      RETURNING *
    `;

    return attachRefreshedPortalCookie(NextResponse.json(updated[0]), session.id);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// DELETE /api/portal/movimentacoes/[id] - Excluir hora extra (50% ou 100%) do próprio funcionário no mês atual
export async function DELETE(request, { params }) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return clearPortalCookie(
        NextResponse.json({ error: 'Sessão expirada. Faça login novamente.' }, { status: 401 })
      );
    }

    const { id } = await params;

    const existing = await sql`
      SELECT * FROM movimentacoes_he
      WHERE id = ${id} AND funcionario_id = ${session.id}
      LIMIT 1
    `;

    if (existing.length === 0) {
      return NextResponse.json({ error: 'Lançamento não encontrado.' }, { status: 404 });
    }

    const mov = existing[0];
    if (!isAllowedPortalMovementType(mov.tipo)) {
      return NextResponse.json(
        { error: 'Apenas horas extras (50% e 100%) podem ser excluídas pelo funcionário.' },
        { status: 403 }
      );
    }

    if (!isDateInCurrentBrazilMonth(mov.data_registro)) {
      return NextResponse.json(
        { error: 'Lançamentos de meses anteriores não podem ser excluídos.' },
        { status: 403 }
      );
    }

    await sql`
      DELETE FROM movimentacoes_he
      WHERE id = ${id} AND funcionario_id = ${session.id}
    `;

    return attachRefreshedPortalCookie(NextResponse.json({ success: true }), session.id);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
