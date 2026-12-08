/* /logout (vercel.json): the Sign out button posts here. */
import { vercel } from '../../server/routes.js';

export const POST = (req: Request) => vercel().auth.logout(req);
export const GET = (req: Request) => vercel().auth.logout(req);
