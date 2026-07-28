import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const staticDir = path.join(__dirname, '..', 'docs');

const app = createServer({ staticDir });
const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT).then((port) => {
  console.log('☁  1 on 1 Cloud Chat is running');
  console.log(`   Open  http://localhost:${port}  in two browser tabs (or share your LAN IP).`);
});

process.on('SIGINT', () => app.close().then(() => process.exit(0)));
process.on('SIGTERM', () => app.close().then(() => process.exit(0)));
