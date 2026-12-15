/* /api/plan: the team's content calendar (server/plan.ts). */
import { vercel } from '../server/routes.js';

export const GET = (req: Request) => vercel().plan.handle(req);
export const POST = (req: Request) => vercel().plan.handle(req);
export const PATCH = (req: Request) => vercel().plan.handle(req);
export const PUT = (req: Request) => vercel().plan.handle(req);
export const DELETE = (req: Request) => vercel().plan.handle(req);
