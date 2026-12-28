import { afterEach, describe, expect, it, vi } from 'vitest';
import { app, runRefresh, type Env } from '../src/index';

const env: Env = {
	APP_URL: 'https://feedme.example.com/',
	API_KEY: 'secret'
};

type FetchHandler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function stubFetch(handler: FetchHandler) {
	const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
		const url =
			typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
		return Promise.resolve(handler(url, init));
	});
	vi.stubGlobal('fetch', mock);
	return mock;
}

function json(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('HTTP routes', () => {
	it('GET /health returns OK', async () => {
		const res = await app.request('/health', {}, env);
		expect(res.status).toBe(200);
		expect(await res.text()).toBe('OK');
	});

	it('POST /refresh rejects a missing or wrong bearer token', async () => {
		const fetchMock = stubFetch(() => json({ feedIds: [] }));

		const noAuth = await app.request('/refresh', { method: 'POST' }, env);
		expect(noAuth.status).toBe(401);

		const wrongAuth = await app.request(
			'/refresh',
			{ method: 'POST', headers: { Authorization: 'Bearer wrong' } },
			env
		);
		expect(wrongAuth.status).toBe(401);

		const missingKey = await app.request(
			'/refresh',
			{ method: 'POST', headers: { Authorization: 'Bearer undefined' } },
			{ ...env, API_KEY: '' }
		);
		expect(missingKey.status).toBe(401);

		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('POST /refresh with the right token returns a summary', async () => {
		stubFetch((url, init) => {
			if (url.endsWith('/api/feeds/refresh')) return json({ feedIds: ['a', 'b'] });
			if (init?.method === 'POST') return new Response(null, { status: 204 });
			return new Response('unexpected', { status: 500 });
		});

		const res = await app.request(
			'/refresh',
			{ method: 'POST', headers: { Authorization: 'Bearer secret' } },
			env
		);

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ total: 2, ok: 2, failed: [] });
	});
});

describe('runRefresh', () => {
	it('lists due feeds and POSTs each one to the SvelteKit app', async () => {
		const calls: { url: string; method: string }[] = [];

		stubFetch((url, init) => {
			calls.push({ url, method: init?.method ?? 'GET' });
			if (url === 'https://feedme.example.com/api/feeds/refresh') {
				return json({ feedIds: ['feed-1', 'feed 2', 'feed/3'] });
			}
			return new Response(null, { status: 204 });
		});

		const summary = await runRefresh(env);

		expect(summary).toEqual({ total: 3, ok: 3, failed: [] });
		expect(calls[0]).toEqual({
			url: 'https://feedme.example.com/api/feeds/refresh',
			method: 'GET'
		});
		expect(calls.slice(1)).toEqual([
			{ url: 'https://feedme.example.com/api/feeds/refresh/feed-1', method: 'POST' },
			{ url: 'https://feedme.example.com/api/feeds/refresh/feed%202', method: 'POST' },
			{ url: 'https://feedme.example.com/api/feeds/refresh/feed%2F3', method: 'POST' }
		]);
	});

	it('does nothing when no feeds are due', async () => {
		const fetchMock = stubFetch(() => json({ feedIds: [] }));

		const summary = await runRefresh(env);

		expect(summary).toEqual({ total: 0, ok: 0, failed: [] });
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('records failed refreshes and continues the rest of the wave', async () => {
		stubFetch((url, init) => {
			if (url.endsWith('/api/feeds/refresh')) {
				return json({ feedIds: ['ok-feed', 'http-error', 'network-error'] });
			}
			if (init?.method === 'POST' && url.endsWith('/ok-feed')) {
				return new Response(null, { status: 204 });
			}
			if (init?.method === 'POST' && url.endsWith('/http-error')) {
				return new Response('boom', { status: 500 });
			}
			throw new Error('network down');
		});

		const summary = await runRefresh(env);

		expect(summary.total).toBe(3);
		expect(summary.ok).toBe(1);
		expect(summary.failed).toEqual(
			expect.arrayContaining([
				{ feedId: 'http-error', status: 500 },
				{ feedId: 'network-error', error: 'network down' }
			])
		);
		expect(summary.failed).toHaveLength(2);
	});

	it('throws when the listing request fails', async () => {
		stubFetch(() => new Response('nope', { status: 503 }));

		await expect(runRefresh(env)).rejects.toThrow(/503/);
	});

	it('throws when the listing response has no feedIds array', async () => {
		stubFetch(() => json({ nope: true }));

		await expect(runRefresh(env)).rejects.toThrow(/Unexpected response/);
	});

	it('caps concurrency at 5', async () => {
		let active = 0;
		let maxActive = 0;

		stubFetch(async (url, init) => {
			if (url.endsWith('/api/feeds/refresh')) {
				return json({ feedIds: Array.from({ length: 12 }, (_, i) => `feed-${i}`) });
			}
			if (init?.method === 'POST') {
				active++;
				maxActive = Math.max(maxActive, active);
				await new Promise((resolve) => setTimeout(resolve, 5));
				active--;
				return new Response(null, { status: 204 });
			}
			return new Response('unexpected', { status: 500 });
		});

		const summary = await runRefresh(env);

		expect(summary.ok).toBe(12);
		expect(maxActive).toBe(5);
	});
});
