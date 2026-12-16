/* /api/push: the browsers you allowed to notify you (server/remind.ts). */
import { vercel } from '../server/routes.js';

export const POST = (req: Request) => vercel().remind.push(req);
export const DELETE = (req: Request) => vercel().remind.push(req);
