import { createApp } from './server';

const port = Number(process.env.PORT || 3000);
const app = await createApp(false);
app.listen(port, '0.0.0.0', () => {
  console.log(`Sora & Loom India server listening on http://0.0.0.0:${port}`);
});
