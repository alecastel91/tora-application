import { NextRequest, NextResponse } from 'next/server';
import { isUuid, proxyAdmin } from '../../../_lib';

/** What a signed-up applicant has added to their TORA profiles so far. Query: ?env=production|test */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // The id joins the upstream URL, so it must be a plain uuid (no traversal).
  if (!isUuid(id)) return NextResponse.json({ error: 'Invalid application id' }, { status: 400 });
  const env = req.nextUrl.searchParams.get('env') === 'test' ? 'test' : 'production';
  return proxyAdmin('prod', `/waitlist/${id}/profiles?env=${env}`);
}
