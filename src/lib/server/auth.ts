import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { getDb } from './db/db';
import { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } from '$app/env/private';
import { getRequestEvent } from '$app/server';

export const auth = betterAuth({
	database: drizzleAdapter(getDb(), {
		provider: 'pg'
	}),
	logger: process.env.NODE_ENV === 'development' ? console : undefined,
	socialProviders: {
		google: {
			clientId: GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID!,
			clientSecret: GOOGLE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET!
		}
	},
	emailAndPassword: {
		enabled: true,
		requireEmailVerification: false
	},
	plugins: [sveltekitCookies(getRequestEvent)]
});
