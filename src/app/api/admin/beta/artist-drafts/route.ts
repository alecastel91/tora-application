import { NextRequest } from 'next/server';
import { draftQueue, draftAction } from '../../_lib';

export const GET = () => draftQueue('beta');
export const POST = (req: NextRequest) => draftAction('beta', req);
