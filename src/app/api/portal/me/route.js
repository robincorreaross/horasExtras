import sql from '@/lib/db';
import {
  attachRefreshedPortalCookie,
  clearPortalCookie,
  getBrazilTodayParts,
  getPortalSession,
} from '@/lib/portal-auth';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET /api/portal/me?month=0-11&year=2026 - Dados e extrato do funcionário autenticado
export async function GET(request) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return clearPortalCookie(
        NextResponse.json({ error: 'Sessão expirada' }, { status: 401 })
      );
    }

    const employees = await sql`
      SELECT id, nome, loja, ativo, COALESCE(saldo_inicial, 0) as saldo_inicial
      FROM colaboradores
      WHERE id::text = ${session.id}
      LIMIT 1
    `;

    if (employees.length === 0 || employees[0].ativo === false) {
      return NextResponse.json({ error: 'Colaborador não encontrado ou inativo' }, { status: 401 });
    }

    const emp = employees[0];
    const brToday = getBrazilTodayParts();

    const { searchParams } = new URL(request.url);
    const monthParam = searchParams.get('month');
    const yearParam = searchParams.get('year');

    const refMonth = monthParam !== null && !isNaN(parseInt(monthParam, 10))
      ? Math.min(11, Math.max(0, parseInt(monthParam, 10)))
      : brToday.monthIndex;
    const refYear = yearParam !== null && !isNaN(parseInt(yearParam, 10))
      ? parseInt(yearParam, 10)
      : brToday.year;

    const mm = String(refMonth + 1).padStart(2, '0');
    const refStart = `${refYear}-${mm}-01`;
    const lastDay = new Date(refYear, refMonth + 1, 0).getDate();
    const refEnd = `${refYear}-${mm}-${String(lastDay).padStart(2, '0')}`;

    const prevResult = await sql`
      SELECT COALESCE(SUM(horas_debito_credito), 0) as total
      FROM movimentacoes_he
      WHERE funcionario_id = ${emp.id}
        AND data_registro < ${refStart}
    `;

    const movimentacoes = await sql`
      SELECT id, funcionario_id, data_registro, tipo, horas_debito_credito, criado_em
      FROM movimentacoes_he
      WHERE funcionario_id = ${emp.id}
        AND data_registro >= ${refStart}
        AND data_registro <= ${refEnd}
      ORDER BY data_registro DESC, criado_em DESC
    `;

    const saldoAnterior = Number(
      (parseFloat(emp.saldo_inicial || 0) + parseFloat(prevResult[0]?.total || 0)).toFixed(2)
    );

    let extra50 = 0;
    let extra100 = 0;
    let totalDebitos = 0;
    let saldoMes = 0;

    for (const m of movimentacoes) {
      const val = parseFloat(m.horas_debito_credito || 0);
      saldoMes += val;
      if (m.tipo === 'extra_50') extra50 += Math.abs(val);
      else if (m.tipo === 'extra_100') extra100 += Math.abs(val);
      else if (val < 0) totalDebitos += Math.abs(val);
    }

    const totalCreditos = Number((extra50 + extra100).toFixed(2));
    totalDebitos = Number(totalDebitos.toFixed(2));
    saldoMes = Number(saldoMes.toFixed(2));
    const saldoAtual = Number((saldoAnterior + saldoMes).toFixed(2));

    const isCurrentMonth = refMonth === brToday.monthIndex && refYear === brToday.year;
    const currentMonthLastDay = new Date(brToday.year, brToday.monthIndex + 1, 0).getDate();
    const currentMonthMm = String(brToday.monthNumber).padStart(2, '0');

    const response = NextResponse.json(
      {
        funcionario: {
          id: emp.id,
          nome: emp.nome,
          loja: emp.loja || '',
        },
        periodo: {
          month: refMonth,
          year: refYear,
          is_current_month: isCurrentMonth,
          current_month: brToday.monthIndex,
          current_year: brToday.year,
          today: brToday.today,
          min_date: `${brToday.year}-${currentMonthMm}-01`,
          max_date: `${brToday.year}-${currentMonthMm}-${String(currentMonthLastDay).padStart(2, '0')}`,
        },
        resumo: {
          saldo_anterior: saldoAnterior,
          extra_50: Number(extra50.toFixed(2)),
          extra_100: Number(extra100.toFixed(2)),
          total_creditos: totalCreditos,
          total_debitos: totalDebitos,
          saldo_mes: saldoMes,
          saldo_atual: saldoAtual,
        },
        movimentacoes,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );

    return attachRefreshedPortalCookie(response, emp.id);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
