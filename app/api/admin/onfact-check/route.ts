import { NextResponse } from 'next/server';
import { checkOnfact } from '@/lib/onfact';
import { requireManager } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/** Admin > Invoices: checks the onFact connection. Read-only, creates nothing. */
export async function POST(req: Request) {
  if (!(await requireManager(req))) return NextResponse.json({ error: 'Not authorised.' }, { status: 401 });
  return NextResponse.json(await checkOnfact());
}
