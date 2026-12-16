/* /api/remind: sends the reminders due, when cron-job.org calls it every 5 minutes (server/remind.ts). */
import { vercel } from '../server/routes.js';

export const GET = (req: Request) => vercel().remind.remind(req);
export const POST = (req: Request) => vercel().remind.remind(req);
