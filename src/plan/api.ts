/* Talking to /api/plan: the team's calendar on the server. */
import type { Network, PlanDesign, PlanItem, PlanMeta, PlanStatus, TeamSetup } from '../../server/plan';

export type { Network, PlanDesign, PlanItem, PlanMeta, PlanStatus, TeamSetup };

export interface Person {
  email: string;
  name: string;
  picture: string | null;
}

/** What a person may change on an entry (the server checks each). */
export type PlanChanges = Partial<Pick<PlanItem, 'title' | 'notes' | 'day' | 'time' | 'networks' | 'status' | 'textX' | 'textLi' | 'meta' | 'thumb' | 'link' | 'rank'>> & { design?: PlanDesign | null };

export class PlanError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** on a clash: the entry as the server has it now */
    readonly item?: PlanItem,
  ) {
    super(code);
  }
}

async function call<T>(method: string, body?: unknown, query = ''): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/plan${query}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new PlanError(0, 'offline');
  }
  const data = (await r.json().catch(() => null)) as (T & { error?: string; item?: PlanItem }) | null;
  if (!r.ok || !data) throw new PlanError(r.status, data?.error ?? (r.status === 404 && !data ? 'no-server' : 'failed'), data?.item);
  return data;
}

export interface PlanList {
  items: PlanItem[];
  zone: string | null;
  /** what the team set once; null until someone has */
  setup: TeamSetup | null;
  people: Person[];
  /** the server's clock: ask "since" this next time */
  now: string;
}

export const planApi = {
  list: (since?: string) => call<PlanList>('GET', undefined, since ? `?since=${encodeURIComponent(since)}` : ''),
  get: (id: string) => call<{ item: PlanItem & { design: PlanDesign | null } }>('GET', undefined, `?id=${encodeURIComponent(id)}`).then(r => r.item),
  create: (items: (PlanChanges & { id: string })[]) => call<{ items: PlanItem[] }>('POST', { items }).then(r => r.items),
  update: (id: string, version: number, changes: PlanChanges) => call<{ item: PlanItem }>('PATCH', { id, version, changes }).then(r => r.item),
  remove: (id: string) => call<{ done: string }>('DELETE', { id }),
  setZone: (zone: string) => call<{ zone: string }>('PUT', { zone }),
  setSetup: (setup: TeamSetup) => call<{ setup: TeamSetup }>('PUT', { setup }).then(r => r.setup),
};

/** A new entry's id, made here so changes can follow before the server has answered. */
export const newPlanId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
