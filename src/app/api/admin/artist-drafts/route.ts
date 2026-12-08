import { NextRequest } from 'next/server';
import { draftQueue, draftAction } from '../_lib';

export const GET = () => draftQueue('prod');
export const POST = (req: NextRequest) => draftAction('prod', req);
