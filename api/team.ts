/* /api/team: the Team page. Owners see the list, add people and remove them. */
import { vercel } from '../server/routes.js';

export const GET = (req: Request) => vercel().team.handle(req);
export const POST = (req: Request) => vercel().team.handle(req);
export const DELETE = (req: Request) => vercel().team.handle(req);
