import { startServer } from './server.js';

// PORT is the conventional variable most PaaS providers inject automatically;
// GATEWAY_PORT is our own override for local/manual runs.
const port = Number(process.env.PORT ?? process.env.GATEWAY_PORT ?? 8787);
startServer(port);
