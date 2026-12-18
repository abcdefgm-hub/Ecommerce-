import { env } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import { configureOrderDatabase, configureRateLimitBindings, configureRuntimeEnvironment, createApp } from './server';

const runtime = env as unknown as Record<string, unknown>;
configureRuntimeEnvironment(runtime);
configureOrderDatabase(runtime.DB as Parameters<typeof configureOrderDatabase>[0]);
configureRateLimitBindings(runtime);

const app = await createApp(true);
app.listen(3000);

export default httpServerHandler({ port: 3000 });
