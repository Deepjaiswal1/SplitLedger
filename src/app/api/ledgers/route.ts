import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { ensureLedgersTable, getSql } from '@/lib/db';

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureLedgersTable();
    const sql = getSql();
    const rows = await sql`
      SELECT
        ledger_id AS "ledgerId",
        group_name AS "groupName",
        members,
        expenses,
        settlements,
        updated_at AS "updatedAt"
      FROM ledgers
      WHERE user_id = ${userId}
      ORDER BY updated_at DESC
    `;
    return NextResponse.json({ ledgers: rows });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { ledgerId, groupName, members, expenses, settlements } = body;

    if (!ledgerId || !groupName || !Array.isArray(members) || !Array.isArray(expenses)) {
      return NextResponse.json({ error: 'Invalid ledger payload' }, { status: 400 });
    }

    await ensureLedgersTable();
    const sql = getSql();
    const now = new Date().toISOString();

    await sql`
      INSERT INTO ledgers (ledger_id, user_id, group_name, members, expenses, settlements, created_at, updated_at)
      VALUES (
        ${ledgerId},
        ${userId},
        ${groupName},
        ${JSON.stringify(members)}::jsonb,
        ${JSON.stringify(expenses)}::jsonb,
        ${JSON.stringify(Array.isArray(settlements) ? settlements : [])}::jsonb,
        ${now}::timestamptz,
        ${now}::timestamptz
      )
      ON CONFLICT (ledger_id) DO UPDATE SET
        group_name = EXCLUDED.group_name,
        members = EXCLUDED.members,
        expenses = EXCLUDED.expenses,
        settlements = EXCLUDED.settlements,
        updated_at = EXCLUDED.updated_at
      WHERE ledgers.user_id = ${userId}
    `;

    return NextResponse.json({ ok: true, ledgerId, updatedAt: now });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const ledgerId = searchParams.get('ledgerId');
  if (!ledgerId) {
    return NextResponse.json({ error: 'Missing ledgerId' }, { status: 400 });
  }

  try {
    await ensureLedgersTable();
    const sql = getSql();
    await sql`
      DELETE FROM ledgers
      WHERE ledger_id = ${ledgerId} AND user_id = ${userId}
    `;
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
