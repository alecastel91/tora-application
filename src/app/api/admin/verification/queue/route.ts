import { proxyAdmin } from '../../_lib';

/** Profiles waiting for an identity decision (CODE_ISSUED / PENDING_REVIEW). */
export const GET = () => proxyAdmin('prod', '/verification/queue');
