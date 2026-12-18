import sql from '@/lib/db';
import { NextResponse } from 'next/server';

// POST /api/funcionarios/[id]/reset-pin - Limpa a senha de 4 dígitos do portal para permitir novo cadastro
export async function POST(request, { params }) {
  try {
    const { id } = await params;

    const result = await sql`
      UPDATE colaboradores
      SET portal_pin_hash = NULL,
          portal_pin_reset_requested = FALSE,
          portal_pin_reset_requested_at = NULL
      WHERE id::text = ${id} OR id_loja::text = ${id}
      RETURNING id, nome
    `;

    if (result.length === 0) {
      return NextResponse.json({ error: 'Colaborador não encontrado' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      id: result[0].id,
      nome: result[0].nome,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
