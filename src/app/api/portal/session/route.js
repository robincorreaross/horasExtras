import sql from '@/lib/db';
import { normalizeCpf } from '@/lib/cpf';
import {
  attachRefreshedPortalCookie,
  hashPin,
  isValidFourDigitPin,
  verifyPin,
} from '@/lib/portal-auth';
import { NextResponse } from 'next/server';

// POST /api/portal/session - Cadastra PIN no primeiro acesso ou valida PIN existente e cria sessão
export async function POST(request) {
  try {
    const body = await request.json();
    const cleanCpf = normalizeCpf(body?.cpf);
    const funcionarioId = body?.funcionario_id;
    const pin = String(body?.pin ?? '').trim();

    if (!cleanCpf || cleanCpf.length !== 11 || !funcionarioId) {
      return NextResponse.json(
        { error: 'Dados de acesso inválidos.' },
        { status: 400 }
      );
    }

    if (!isValidFourDigitPin(pin)) {
      return NextResponse.json(
        { error: 'A senha deve conter exatamente 4 números.' },
        { status: 400 }
      );
    }

    const rows = await sql`
      SELECT id, nome, loja, ativo, portal_pin_hash
      FROM colaboradores
      WHERE id::text = ${String(funcionarioId)}
        AND regexp_replace(COALESCE(cpf, ''), '\D', '', 'g') = ${cleanCpf}
      LIMIT 1
    `;

    if (rows.length === 0 || rows[0].ativo === false) {
      return NextResponse.json(
        { error: 'Não foi possível validar seu acesso.' },
        { status: 401 }
      );
    }

    const emp = rows[0];

    if (!emp.portal_pin_hash) {
      // Primeiro acesso (ou após redefinição pelo admin): cadastra a senha de 4 números
      const pinHash = hashPin(pin);
      await sql`
        UPDATE colaboradores
        SET portal_pin_hash = ${pinHash},
            portal_pin_reset_requested = FALSE,
            portal_pin_reset_requested_at = NULL
        WHERE id = ${emp.id}
      `;
    } else {
      // Acesso normal: verifica senha de 4 números
      if (!verifyPin(pin, emp.portal_pin_hash)) {
        return NextResponse.json(
          { error: 'Senha incorreta. Tente novamente ou clique em "Esqueci minha senha".' },
          { status: 401 }
        );
      }
    }

    const response = NextResponse.json({
      success: true,
      funcionario: {
        id: emp.id,
        nome: emp.nome,
        loja: emp.loja || '',
      },
    });

    return attachRefreshedPortalCookie(response, emp.id);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
