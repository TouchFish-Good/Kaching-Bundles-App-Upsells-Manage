import { env } from 'cloudflare:test';
import { beforeEach, expect, it, vi } from 'vitest';
import worker from '../index';
import { AdminStore } from '../db/admin-store';
import migrationSql from '../migrations/0001_admin_auth.sql?raw';

const context = {
  passThroughOnException() {},
  waitUntil() {},
} as unknown as ExecutionContext;

function request(path: string, init: RequestInit = {}): Request {
  return new Request(`https://admin.example${path}`, init);
}

async function applyMigration(): Promise<void> {
  await env.ADMIN_DB.exec(`
    DROP TABLE IF EXISTS admin_login_attempts;
    DROP TABLE IF EXISTS admin_audit;
    DROP TABLE IF EXISTS admin_sessions;
    DROP TABLE IF EXISTS admin_owner_lock;
    DROP TABLE IF EXISTS admin_users;
  `);
  for (const statement of migrationSql.split(';')) {
    const sql = statement.trim();
    if (sql) await env.ADMIN_DB.prepare(sql).run();
  }
}

async function loggedInFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const store = new AdminStore(env.ADMIN_DB);
  await store.createOwner({ email: 'owner@example.com', password: 'strong-passphrase-123' });
  const login = await worker.fetch(request('/admin-api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'owner@example.com', password: 'strong-passphrase-123' }),
  }), env, context);
  const cookie = login.headers.get('Set-Cookie')!.split(';')[0];
  return worker.fetch(request(path, { ...init, headers: { ...(init.headers ?? {}), Cookie: cookie } }), env, context);
}

async function ownerCookie(): Promise<string> {
  const store = new AdminStore(env.ADMIN_DB);
  await store.createOwner({ email: 'owner@example.com', password: 'strong-passphrase-123' });
  const login = await worker.fetch(request('/admin-api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'owner@example.com', password: 'strong-passphrase-123' }),
  }), env, context);
  return login.headers.get('Set-Cookie')!.split(';')[0];
}

async function ownerSession(): Promise<{ cookie: string; csrfToken: string }> {
  const cookie = await ownerCookie();
  const response = await worker.fetch(request('/admin-api/v1/auth/me', { headers: { Cookie: cookie } }), env, context);
  const body = await response.json() as { data: { csrfToken: string } };
  return { cookie, csrfToken: body.data.csrfToken };
}

beforeEach(applyMigration);

it('preserves zero and positive campaign counts and rejects invalid counts without inventing missing values', async () => {
  const { projectSource } = await import('../source-projection');
  const store = { storeId: '42', handle: 'shop', scope: '', status: 'installed', installedAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', subscription: null };
  const project = (extra: Record<string, unknown>) => projectSource('/stores', { status: 200, body: { data: { total: 1, items: [{ ...store, ...extra }] } } });
  for (const campaignCount of [0, 2, 10]) expect(project({ campaignCount }).body).toMatchObject({ data: { items: [{ campaignCount }] } });
  expect(JSON.stringify(project({}).body)).not.toContain('campaignCount');
  for (const campaignCount of [-1, 1.5, '10', null]) expect(() => project({ campaignCount })).toThrow('INVALID_SOURCE');
});

it('preserves validated optional next-period dates for store lists and details', async () => {
  const subscription = { state: 'active', plan: 'ultra', validUntil: 1796000000000, graceUntil: null, lastVerifiedAt: 1795400000000, nextStartsAt: 1796000000000, nextEndsAt: 1798000000000 };
  const store = { storeId: '42', handle: 'shop', scope: '', status: 'installed', installedAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', subscription };
  const { projectSource } = await import('../source-projection');
  expect(projectSource('/stores', { status: 200, body: { data: { total: 1, items: [store] } } }).body).toMatchObject({ data: { items: [{ subscription }] } });
  expect(projectSource('/stores/42', { status: 200, body: { data: { ...store, installations: [] } } }).body).toMatchObject({ data: { subscription } });
  expect(() => projectSource('/stores', { status: 200, body: { data: { total: 1, items: [{ ...store, subscription: { ...subscription, nextStartsAt: 'invalid' } }] } } })).toThrow();
});

it('forwards subscription status with search, installation and pagination filters', async () => {
  const fetch = vi.fn(async () => Response.json({ data: { total: 0, items: [] } }));
  env.MERCHANT_APP = { fetch } as unknown as Fetcher;
  env.ADMIN_INTERNAL_SECRET = 'test-admin-internal-secret';
  const response = await loggedInFetch('/admin-api/v1/stores?subscriptionStatus=expired&status=installed&query=shop&limit=25&offset=25');
  expect(response.status).toBe(200);
  const url = new URL((fetch.mock.calls[0] as unknown as [Request])[0].url);
  expect(url.searchParams.get('subscriptionStatus')).toBe('expired');
  expect(url.searchParams.get('status')).toBe('installed');
  expect(url.searchParams.get('query')).toBe('shop');
  expect(url.searchParams.get('offset')).toBe('25');
});

it('rejects invalid subscription filters before calling the merchant application', async () => {
  const fetch = vi.fn();
  env.MERCHANT_APP = { fetch } as unknown as Fetcher;
  const response = await loggedInFetch('/admin-api/v1/stores?subscriptionStatus=invalid');
  expect(response.status).toBe(422);
  expect(fetch).not.toHaveBeenCalled();
});

it('forwards validated list sorting and rejects unsafe column names before calling the source', async () => {
  const fetch = vi.fn(async () => Response.json({ data: { total: 0, items: [] } }));
  env.MERCHANT_APP = { fetch } as unknown as Fetcher;
  env.ADMIN_INTERNAL_SECRET = 'test-admin-internal-secret';
  const { cookie } = await ownerSession();
  for (const [route, sortBy] of [['stores', 'handle'], ['campaigns', 'tierCount']]) {
    const response = await worker.fetch(request(`/admin-api/v1/${route}?sortBy=${sortBy}&sortDirection=desc&limit=25&offset=25`, { headers: { Cookie: cookie } }), env, context);
    expect(response.status).toBe(200);
    const url = new URL((fetch.mock.calls.at(-1) as unknown as [Request])[0].url);
    expect(url.searchParams.get('sortBy')).toBe(sortBy);
    expect(url.searchParams.get('sortDirection')).toBe('desc');
    const calls = fetch.mock.calls.length;
    const bad = await worker.fetch(request(`/admin-api/v1/${route}?sortBy=not_a_column&sortDirection=asc`, { headers: { Cookie: cookie } }), env, context);
    expect(bad.status).toBe(422);
    expect(fetch.mock.calls).toHaveLength(calls);
  }
});

it.each([
  { state: 'active' },
  { state: 'unactive', isTrial: true },
  { state: 'expired', isTrial: true },
  { state: 'cancelled', isTrial: false },
  { state: 'pending', isTrial: false },
  { state: 'scheduled', isTrial: true },
])('signs Service Binding paths and preserves a safe $state subscription summary', async ({ state, ...metadata }) => {
  const fetch = vi.fn(async (_request: Request) => new Response(JSON.stringify({
    data: {
      total: 1,
      accessToken: 'never-return-this',
      items: [{
        storeId: 'store-42',
        handle: 'shop',
        scope: '',
        status: 'installed',
        installedAt: '2026-10-14T01:00:00Z',
        updatedAt: '2026-10-14T02:00:00Z',
        subscription: {
          state,
          ...metadata,
          plan: 'ultra',
          validUntil: 1796256000000,
          graceUntil: null,
          lastVerifiedAt: 1793664000000,
        },
        accessToken: 'never-return-this',
      }],
    },
  })));
  env.MERCHANT_APP = { fetch } as unknown as Fetcher;
  env.ADMIN_INTERNAL_SECRET = 'test-admin-internal-secret';

  const response = await loggedInFetch('/admin-api/v1/stores?limit=25');

  expect(response.status).toBe(200);
  const payload = await response.json() as { data: { items: Array<{ subscription?: unknown }> } };
  expect(payload.data.items[0]?.subscription).toEqual({
    state, ...metadata, plan: 'ultra', validUntil: 1796256000000, graceUntil: null, lastVerifiedAt: 1793664000000,
  });
  expect(JSON.stringify(payload)).not.toContain('never-return-this');
  const internalRequest = fetch.mock.calls[0][0] as Request;
  expect(new URL(internalRequest.url).pathname).toBe('/internal/admin-read/v1/stores');
  expect(internalRequest.headers.get('x-admin-timestamp')).toMatch(/^\d{13}$/);
  expect(internalRequest.headers.get('x-admin-nonce')).toMatch(/^[0-9a-f-]{36}$/);
  expect(internalRequest.headers.get('x-admin-signature')).toMatch(/^[a-f0-9]{64}$/);
});

it('maps merchant 404 responses and audits the sensitive read as not found', async () => {
  env.MERCHANT_APP = { fetch: async () => new Response(JSON.stringify({ error: { code: 'NOT_FOUND' } }), { status: 404 }) } as unknown as Fetcher;
  env.ADMIN_INTERNAL_SECRET = 'test-admin-internal-secret';

  const response = await loggedInFetch('/admin-api/v1/stores/store-missing');

  expect(response.status).toBe(404);
  const audit = await new AdminStore(env.ADMIN_DB).listAudit({});
  expect(audit.items).toContainEqual(expect.objectContaining({
    action: 'read.sensitive',
    result: 'not_found',
    targetId: 'store-missing',
  }));
});

it('forwards application-request filters and projects only the diagnostic summary fields', async () => {
  const fetch = vi.fn(async (_request: Request) => new Response(JSON.stringify({
    data: {
      total: 1,
      items: [{
        id: 'request-1', traceId: '550e8400-e29b-41d4-a716-446655440000', storeId: '42', handle: 'alpha',
        route: '/api/quantity-breaks/campaigns', method: 'GET', httpStatus: 429, durationMs: 120,
        outcome: 'client_error', occurredAt: '2026-11-04T10:42:00.000Z', authorization: 'never-return-this',
      }],
    },
  })));
  env.MERCHANT_APP = { fetch } as unknown as Fetcher;
  env.ADMIN_INTERNAL_SECRET = 'test-admin-internal-secret';

  const response = await loggedInFetch('/admin-api/v1/diagnostics/requests?storeId=42&traceId=550e8400-e29b-41d4-a716-446655440000&method=GET&outcome=client_error&httpStatus=429&limit=25&offset=0');

  expect(response.status).toBe(200);
  const payload = JSON.stringify(await response.json());
  expect(payload).toContain('alpha');
  expect(payload).not.toContain('never-return-this');
  const forwarded = new URL((fetch.mock.calls[0][0] as Request).url);
  expect(forwarded.pathname).toBe('/internal/admin-read/v1/diagnostics/requests');
  expect(forwarded.searchParams.get('method')).toBe('GET');
  expect(forwarded.searchParams.get('outcome')).toBe('client_error');
  expect(forwarded.searchParams.get('httpStatus')).toBe('429');
});

it('projects the safe Error context while stripping credential-like source fields', async () => {
  env.MERCHANT_APP = { fetch: async () => new Response(JSON.stringify({ data: { total: 1, items: [{
    id: 1, storeId: '42', handle: 'alpha', kind: 'worker_http_failure', severity: 'error', code: 'HTTP_503',
    traceId: '550e8400-e29b-41d4-a716-446655440000', source: 'worker', operation: 'worker_http_failure',
    route: '/api/quantity-breaks/campaigns', method: 'GET', httpStatus: 503, message: '上游服务暂不可用',
    relatedTraceId: null, occurredAt: '2026-11-04T10:42:00.000Z', authorization: 'never-return-this',
  }] } })) } as unknown as Fetcher;
  env.ADMIN_INTERNAL_SECRET = 'test-admin-internal-secret';

  const response = await loggedInFetch('/admin-api/v1/events/errors?limit=25&offset=0');

  expect(response.status).toBe(200);
  const payload = JSON.stringify(await response.json());
  expect(payload).toContain('GET');
  expect(payload).toContain('上游服务暂不可用');
  expect(payload).not.toContain('never-return-this');
});

it('maps malformed and replay-rejected merchant responses to source unavailable', async () => {
  env.ADMIN_INTERNAL_SECRET = 'test-admin-internal-secret';
  env.MERCHANT_APP = { fetch: async () => new Response('<html>unexpected</html>') } as unknown as Fetcher;
  expect((await loggedInFetch('/admin-api/v1/stores')).status).toBe(503);

  await applyMigration();
  env.MERCHANT_APP = { fetch: async () => new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED' } }), { status: 401 }) } as unknown as Fetcher;
  expect((await loggedInFetch('/admin-api/v1/stores')).status).toBe(503);
});

it.each([
  { reason: 'timeout', status: null, fetch: async () => { throw new DOMException('token=never-log-this', 'TimeoutError'); } },
  { reason: 'invalid_json', status: 502, fetch: async () => new Response('token=never-log-this', { status: 502 }) },
  { reason: 'upstream_http', status: 401, fetch: async () => Response.json({ error: { code: 'UNAUTHORIZED', secret: 'never-log-this' } }, { status: 401 }) },
  { reason: 'invalid_source', status: 200, fetch: async () => Response.json({ data: { secret: 'never-log-this' } }) },
])('logs safe source failure context for $reason', async ({ reason, status, fetch }) => {
  env.ADMIN_INTERNAL_SECRET = 'test-admin-internal-secret';
  env.MERCHANT_APP = { fetch } as unknown as Fetcher;
  const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const response = await loggedInFetch('/admin-api/v1/campaigns?query=never-log-this');
    expect(response.status).toBe(503);
    const body = await response.json() as { requestId: string };
    const log = JSON.parse(warnings.mock.calls[0][0] as string);
    expect(log).toMatchObject({ event: 'admin_source_read_failed', requestId: body.requestId, path: '/campaigns', reason, upstreamStatus: status });
    expect(log.traceId).toBe(response.headers.get('x-trace-id'));
    expect(log.durationMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify([warnings.mock.calls, body])).not.toContain('never-log-this');
    expect(JSON.stringify([warnings.mock.calls, body])).not.toContain('test-admin-internal-secret');
  } finally { warnings.mockRestore(); }
});

it('blocks sensitive responses when their audit write fails', async () => {
  env.MERCHANT_APP = { fetch: async () => new Response(JSON.stringify({
    data: { storeId: 'store-42', handle: 'shop', scope: '', status: 'installed', installedAt: '2026-10-14T01:00:00Z', updatedAt: '2026-10-14T02:00:00Z', installations: [] },
  })) } as unknown as Fetcher;
  env.ADMIN_INTERNAL_SECRET = 'test-admin-internal-secret';
  const cookie = await ownerCookie();
  const failedAuditDb = new Proxy(env.ADMIN_DB, {
    get(target, property, receiver) {
      if (property === 'prepare') return (sql: string) => {
        if (sql.startsWith('INSERT INTO admin_audit')) throw new Error('audit unavailable');
        return target.prepare(sql);
      };
      return Reflect.get(target, property, receiver);
    },
  });

  const response = await worker.fetch(request('/admin-api/v1/stores/store-42', { headers: { Cookie: cookie } }), {
    ...env,
    ADMIN_DB: failedAuditDb,
  }, context);

  expect(response.status).toBe(503);
  await expect(response.json()).resolves.toMatchObject({ error: { code: 'AUDIT_UNAVAILABLE' } });
});

it('signs a feedback status change, requires CSRF, and audits the Owner action', async () => {
  const fetch = vi.fn(async (_request: Request) => new Response(JSON.stringify({
    data: {
      feedback: {
        id: 'request-1', status: 'approved', authorLabel: '商家', isMine: false, title: '标题', content: '内容', voteCount: 0,
        commentCount: 0, voted: false, createdAt: '2026-10-14T01:00:00Z', updatedAt: '2026-10-14T01:00:00Z', canWithdraw: false, comments: [], replies: [],
      },
    },
  })));
  env.MERCHANT_APP = { fetch } as unknown as Fetcher;
  env.ADMIN_INTERNAL_SECRET = 'test-admin-internal-secret';

  const forbidden = await loggedInFetch('/admin-api/v1/feedback/request-1/status', {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'approved' }),
  });
  expect(forbidden.status).toBe(403);

  await applyMigration();
  const { cookie, csrfToken } = await ownerSession();
  const success = await worker.fetch(request('/admin-api/v1/feedback/request-1/status', {
    method: 'PATCH',
    headers: { Cookie: cookie, 'content-type': 'application/json', 'x-csrf-token': csrfToken },
    body: JSON.stringify({ status: 'approved' }),
  }), env, context);

  expect(success.status).toBe(200);
  const internalRequest = fetch.mock.calls.at(-1)![0] as Request;
  expect(internalRequest.method).toBe('PATCH');
  expect(new URL(internalRequest.url).pathname).toBe('/internal/admin/v1/feedback/request-1/status');
  expect(await internalRequest.json()).toEqual({ status: 'approved' });
  const audit = await new AdminStore(env.ADMIN_DB).listAudit({});
  expect(audit.items).toContainEqual(expect.objectContaining({ action: 'feedback.status_changed', result: 'success', targetId: 'request-1' }));
});

it('projects only approved Owner feedback fields and maps merchant failures to SOURCE_UNAVAILABLE', async () => {
  env.ADMIN_INTERNAL_SECRET = 'test-admin-internal-secret';
  env.MERCHANT_APP = { fetch: async () => new Response(JSON.stringify({ data: { accessToken: 'secret', items: [] } })) } as unknown as Fetcher;

  const invalid = await loggedInFetch('/admin-api/v1/feedback?limit=25&offset=0');
  expect(invalid.status).toBe(503);

  await applyMigration();
  env.MERCHANT_APP = { fetch: async () => new Response(JSON.stringify({
    data: {
      total: 1,
      offset: 0,
      items: [{
        id: 'request-1', storeId: 'store-1', handle: 'alpha', isAnonymous: true, title: '标题', excerpt: '内容摘要',
        status: 'pending', displayStatus: 'pending', hiddenReason: null, voteCount: 0, commentCount: 0,
        createdAt: '2026-10-14T01:00:00Z', updatedAt: '2026-10-14T01:00:00Z', hasOfficialReply: false, accessToken: 'secret',
      }],
    },
  })) } as unknown as Fetcher;
  const response = await loggedInFetch('/admin-api/v1/feedback?limit=25&offset=0');
  expect(response.status).toBe(200);
  expect(JSON.stringify(await response.json())).not.toContain('secret');
});

it('protects unread counts with Owner auth and read acknowledgements with CSRF', async () => {
  env.ADMIN_INTERNAL_SECRET = 'test-admin-internal-secret';
  const sent: Request[] = [];
  env.MERCHANT_APP = { fetch: async (req: Request) => {
    sent.push(req);
    return Response.json({ data: req.method === 'GET' ? { feedback: 2, comments: 3, ignored: 'private' } : { read: true } });
  } } as unknown as Fetcher;
  expect((await worker.fetch(request('/admin-api/v1/feedback-notifications'), env, context)).status).toBe(401);
  const { cookie, csrfToken } = await ownerSession();
  const counts = await worker.fetch(request('/admin-api/v1/feedback-notifications', { headers: { Cookie: cookie } }), env, context);
  expect(counts.status).toBe(200);
  expect((await counts.json() as any).data).toEqual({ feedback: 2, comments: 3 });
  const path = '/admin-api/v1/feedback/request-1/read';
  expect((await worker.fetch(request(path, { method: 'POST', headers: { Cookie: cookie }, body: '{"commentIds":[]}' }), env, context)).status).toBe(403);
  const headers = { Cookie: cookie, 'x-csrf-token': csrfToken, 'content-type': 'application/json' };
  expect((await worker.fetch(request(path, { method: 'POST', headers, body: '{"commentIds":["bad/id"]}' }), env, context)).status).toBe(422);
  const result = await worker.fetch(request(path, { method: 'POST', headers, body: '{"commentIds":["comment-1"]}' }), env, context);
  expect(result.status).toBe(200);
  expect((await result.json() as any).data).toEqual({ read: true });
  expect(new URL(sent.at(-1)!.url).pathname).toBe('/internal/admin/v1/feedback/request-1/read');
  expect(await sent.at(-1)!.json()).toEqual({ commentIds: ['comment-1'] });
});

it('preserves unread flags, rejects malformed flags and strips private read timestamps', async () => {
  const { projectSource } = await import('../source-projection');
  const summary = { id: 'request-1', storeId: 'store-1', handle: 'shop', isAnonymous: false, title: 'Title', excerpt: 'Body', status: 'pending', displayStatus: 'pending', hiddenReason: null, voteCount: 0, commentCount: 0, createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', hasOfficialReply: false };
  const project = (extra: Record<string, unknown>) => projectSource('/feedback', { status: 200, body: { data: { total: 1, offset: 0, items: [{ ...summary, ...extra }] } } });
  expect(project({ isNew: true, owner_read_at: 'private' }).body).toMatchObject({ data: { items: [{ isNew: true }] } });
  expect(JSON.stringify(project({ isNew: false, owner_read_at: 'private' }).body)).not.toContain('private');
  expect(() => project({ isNew: 'true' })).toThrow();
  for (const counts of [{ feedback: -1, comments: 0 }, { feedback: 0, comments: 1.5 }, { feedback: 1 }]) {
    expect(() => projectSource('/feedback-notifications', { status: 200, body: { data: counts } })).toThrow();
  }
});
