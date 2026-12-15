/* /api/image: pictures in the calendar's designs, for everyone on the team (server/plan.ts). */
import { vercel } from '../server/routes.js';

export const GET = (req: Request) => vercel().plan.image(req);
export const POST = (req: Request) => vercel().plan.image(req);
