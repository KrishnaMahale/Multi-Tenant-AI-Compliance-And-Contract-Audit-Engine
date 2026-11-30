import http from 'node:http';
import { createApp } from './app.js';

/**
 * HTTP server bootstrap and graceful shutdown entrypoint.
 * Binds the Express app to the configured PORT and handles SIGINT/SIGTERM.
 */
const port = Number(process.env.PORT ?? 3000);
const app = createApp();
const server = http.createServer(app);

server.listen(port, () => {
  console.log(`gateway-node listening on port ${port}`);
});

function shutdown(signal: NodeJS.Signals): void {
  console.log(`Received ${signal}, shutting down gateway-node gracefully...`);
  server.close((err) => {
    if (err) {
      console.error('Error during server shutdown:', err);
      process.exit(1);
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
