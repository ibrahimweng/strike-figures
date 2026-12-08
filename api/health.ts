/* /api/health: what is set up on this deployment (sign-in, team list, database), never the values. */
import { vercel } from '../server/routes.js';

export const GET = () => vercel().auth.health();
