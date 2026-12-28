import { Hono } from 'hono';
import { logger } from 'hono/logger';

export type Env = {
	APP_URL: string;
	API_KEY: string;
};

export type RefreshSummary = {
	total: number;
	ok: number;
	failed: { feedId: string; status?: number; error?: string }[];
};

// Mirrors the old backlite NumWorkers: 5. Workers also cap simultaneous
// outbound connections per invocation at 6, so keep this at or below 6.
const CONCURRENCY = 5;

async function listDueFeedIds(baseUrl: string): Promise<string[]> {
	const res = await fetch(`${baseUrl}/api/feeds/refresh`);

	if (!res.ok) {
		await res.body?.cancel();
		throw new Error(`Failed to list feeds to refresh: ${res.status} ${res.statusText}`);
	}

	const body = (await res.json()) as { feedIds?: unknown };

	if (!Array.isArray(body.feedIds)) {
		throw new Error('Unexpected response while listing feeds to refresh');
	}

	return body.feedIds.filter((id): id is string => typeof id === 'string');
}

export async function runRefresh(env: Env): Promise<RefreshSummary> {
	const baseUrl = env.APP_URL.replace(/\/+$/, '');
	const feedIds = await listDueFeedIds(baseUrl);

	const summary: RefreshSummary = { total: feedIds.length, ok: 0, failed: [] };

	let next = 0;

	const worker = async () => {
		while (next < feedIds.length) {
			const feedId = feedIds[next++];

			try {
				const res = await fetch(`${baseUrl}/api/feeds/refresh/${encodeURIComponent(feedId)}`, {
					method: 'POST'
				});

				// Drain the body so the connection can be reused/released.
				await res.body?.cancel();

				if (res.ok) {
					summary.ok++;
				} else {
					summary.failed.push({ feedId, status: res.status });
					console.error('Feed refresh failed', { feedId, status: res.status });
				}
			} catch (error) {
				summary.failed.push({
					feedId,
					error: error instanceof Error ? error.message : String(error)
				});
				console.error('Feed refresh error', { feedId, error });
			}
		}
	};

	await Promise.all(Array.from({ length: Math.min(CONCURRENCY, feedIds.length) }, () => worker()));

	return summary;
}

export const app = new Hono<{ Bindings: Env }>();

app.use(logger());

app.get('/health', (c) => c.text('OK'));

app.post('/refresh', async (c) => {
	const apiKey = c.env.API_KEY;

	if (!apiKey || c.req.header('Authorization') !== `Bearer ${apiKey}`) {
		return c.text('Unauthorized', 401);
	}

	try {
		const summary = await runRefresh(c.env);
		return c.json(summary);
	} catch (error) {
		console.error('Refresh wave failed', error);
		return c.json({ message: error instanceof Error ? error.message : 'Refresh wave failed' }, 502);
	}
});

app.notFound((c) => c.text('Not Found', 404));

export default {
	fetch: app.fetch,
	async scheduled(_controller, env, _ctx) {
		try {
			const summary = await runRefresh(env);
			console.log('Scheduled refresh complete', summary);
		} catch (error) {
			console.error('Scheduled refresh failed', error);
			throw error;
		}
	}
} satisfies ExportedHandler<Env>;
