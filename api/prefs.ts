/* /api/prefs: your reminder choices (server/remind.ts). */
import { vercel } from '../server/routes.js';

export const GET = (req: Request) => vercel().remind.prefs(req);
export const PUT = (req: Request) => vercel().remind.prefs(req);
export const POST = (req: Request) => vercel().remind.prefs(req);
