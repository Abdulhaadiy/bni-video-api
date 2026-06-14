import express from 'express';
import { execSync } from 'child_process';

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  next();
});

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'BNI Video API' }));

// Higgsfield — génération et polling
app.post('/higgsfield', async (req, res) => {
  const { prompt, model = 'marketing_studio_video', duration = 5, job_id } = req.body || {};

  // Vérifier statut job existant
  if (job_id) {
    try {
      const result = execSync(`higgsfield generate list --json 2>/dev/null`, { encoding: 'utf8', timeout: 15000 });
      const lines = result.trim().split('\n').filter(l => l.startsWith('{') || l.startsWith('['));
      let jobs = [];
      try { jobs = JSON.parse(lines.join('')); } catch(e) { jobs = []; }
      if (!Array.isArray(jobs)) jobs = [jobs];
      const job = jobs.find(j => j.id === job_id);
      if (!job) return res.json({ status: 'processing', job_id });
      if ((job.status === 'completed' || job.status === 'done') && job.output_url) {
        return res.json({ status: 'done', url: job.output_url });
      }
      if (job.status === 'failed') return res.status(500).json({ error: 'Génération échouée' });
      return res.json({ status: 'processing', job_id });
    } catch(e) { return res.status(500).json({ error: 'Poll error: ' + e.message }); }
  }

  if (!prompt) return res.status(400).json({ error: 'prompt requis' });

  try {
    const safePrompt = prompt.replace(/"/g, "'").replace(/`/g, "'").substring(0, 500);
    const cmd = `higgsfield generate create ${model} --prompt "${safePrompt}" --duration ${Math.min(duration, 10)}`;
    const result = execSync(cmd, { encoding: 'utf8', timeout: 30000 });
    const jobId = result.trim();
    if (!jobId || jobId.length < 10) return res.status(500).json({ error: 'No job ID: ' + result });
    return res.json({ status: 'submitted', job_id: jobId });
  } catch(e) { return res.status(500).json({ error: 'Submit error: ' + e.message }); }
});

// Kling via fal.ai (backup)
app.post('/video', async (req, res) => {
  const { prompt, duration = 5, request_id } = req.body || {};
  if (!process.env.FAL_API_KEY) return res.status(500).json({ error: 'FAL_API_KEY not configured' });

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
    if (!data.request_id) return res.status(500).json({ error: 'No request ID' });
    return res.json({ status: 'submitted', request_id: data.request_id });
  } catch(e) { return res.status(500).json({ error: e.message }); }
});

app.listen(process.env.PORT || 3001, () => console.log('BNI Video API running on port ' + (process.env.PORT || 3001)));
