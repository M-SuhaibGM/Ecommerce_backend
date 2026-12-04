import app from './app';
import { env } from './config/env';
import { prisma } from './models/db';

const server = app.listen(env.port, () => {
  console.log(`🚀 Server running on http://localhost:${env.port}`);
  console.log(`🌐 Environment: ${env.nodeEnv}`);
  console.log(`🔗 Google OAuth callback: ${env.googleCallbackUrl}`);
});

const renderExternalUrl = process.env.RENDER_EXTERNAL_URL;
let healthPingInFlight = false;

async function pingRenderHealth() {
  if (!renderExternalUrl || healthPingInFlight) return;
  healthPingInFlight = true;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const healthUrl = new URL('/health', renderExternalUrl);
    const response = await fetch(healthUrl, { signal: controller.signal });
    if (!response.ok) {
      console.error(`[keep-alive] Health request returned ${response.status}.`);
    }
    await response.body?.cancel();
  } catch (error) {
    console.error('[keep-alive] Health request failed.', error);
  } finally {
    clearTimeout(timeout);
    healthPingInFlight = false;
  }
}

// Render free web services sleep after a period without inbound requests.
const keepAliveTimer = renderExternalUrl
  ? setInterval(() => void pingRenderHealth(), 60_000)
  : undefined;

if (keepAliveTimer) {
  console.log('[keep-alive] Render health ping enabled (every 60 seconds).');
}

// Graceful shutdown
async function shutdown(signal: string) {
  console.log(`\n${signal} received. Shutting down...`);
  if (keepAliveTimer) clearInterval(keepAliveTimer);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));