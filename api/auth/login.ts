/* /login (vercel.json): off to the WorkOS sign-in page. */
import { vercel } from '../../server/routes.js';

export const GET = (req: Request) => vercel().auth.login(req);
