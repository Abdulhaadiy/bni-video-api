import express from 'express';
const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  next();
});

app.post('/video', async (req, res) => {
  const { prompt, duration = 5, request_id } = req.body || {};
  if (!process.env.FAL_API_KEY) return res.status(500).json({ error: 'FAL_API_KEY not configured' });

  // Vérifier statut requête existante
  if (request_id) {
    try {
      const poll = await fetch(`https://queue.fal.run/fal-ai/kling-video/v1.6/standard/text-to-video/requests/${request_id}`, {
        headers: { 'Authorization': `Key ${process.env.FAL_API_KEY}` }
      });
      const data = await poll.json();
      if (data.status === 'COMPLETED' && data.output?.video?.url) return res.json({ status: 'done', url: data.output.video.url });
      if (data.status === 'FAILED') return res.status(500).json({ error: 'Génération échouée' });
      return res.json({ status: 'processing', request_id });
    } catch(e) { return res.status(500).json({ error: e.message }); }
  }

  if (!prompt) return res.status(400).json({ error: 'prompt requis' });

  try {
    const submit = await fetch('https://queue.fal.run/fal-ai/kling-video/v1.6/standard/text-to-video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Key ${process.env.FAL_API_KEY}` },
      body: JSON.stringify({ prompt, duration: duration <= 5 ? '5' : '10', aspect_ratio: '16:9', negative_prompt: 'low quality, blurry, watermark' }),
    });
    const data = await submit.json();
    if (!submit.ok) return res.status(submit.status).json({ error: data.detail || JSON.stringify(data) });
    if (!data.request_id) return res.status(500).json({ error: 'No request ID: ' + JSON.stringify(data) });
    return res.json({ status: 'submitted', request_id: data.request_id });
  } catch(e) { return res.status(500).json({ error: e.message }); }
});

app.get('/health', (req, res) => res.json({ status: 'ok' }));
app.listen(process.env.PORT || 3001, () => console.log('BNI Video API running'));
