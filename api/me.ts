/* /api/me: who is signed in, and whether they are on the team list. */
import { vercel } from '../server/routes.js';

export const GET = (req: Request) => vercel().auth.me(req);
