import { defineEnvVars } from '@sveltejs/kit/env';

// @migration-task Review usage of dynamic environment variables. They fall back to the empty string if not present, which may not be what you want.
export const variables = defineEnvVars({
	GOOGLE_CLIENT_ID: { schema: (input) => input ?? '' },
	GOOGLE_CLIENT_SECRET: { schema: (input) => input ?? '' },
	BUCKET_URL: { static: true },
	S3_ACCESS_KEY_ID: { static: true },
	S3_ACCESS_KEY_SECRET: { static: true },
	DATABASE_URL: { schema: (input) => input ?? '' }
});
