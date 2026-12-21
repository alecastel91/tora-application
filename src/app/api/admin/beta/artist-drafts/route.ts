import { NextRequest } from 'next/server';
import { draftQueue, draftAction } from '../../_lib';

export const GET = (req: NextRequest) => draftQueue('beta', req);
export const POST = (req: NextRequest) => draftAction('beta', req);
