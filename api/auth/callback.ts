/* /callback (vercel.json): WorkOS sends people back here after they sign in. */
import { vercel } from '../../server/routes.js';

export const GET = (req: Request) => vercel().auth.callback(req);
