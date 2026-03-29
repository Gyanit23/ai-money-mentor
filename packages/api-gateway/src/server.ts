import express, { Request, Response } from 'express';
import path from 'path';
import {
  createProfile,
  getProfile,
  updateProfile,
  deleteProfile,
  getHealthScore,
  getFireRoadmap,
  postLifeEvent,
  parseForm16Route,
  postManualTax,
  getTaxAnalysis,
  postCouplesSession,
  joinCouplesSession,
  postPortfolioParse,
} from './index';

const app = express();
app.use(express.json());

// Serve static frontend files
app.use(express.static(path.join(__dirname, '../public')));

// ─── Profile ──────────────────────────────────────────────────────────────────
app.post('/api/profile', async (req: Request, res: Response) => {
  const result = await createProfile(req.body);
  res.status(result.status).json(result.body);
});

app.get('/api/profile/:userId', async (req: Request, res: Response) => {
  const result = await getProfile(String(req.params.userId));
  res.status(result.status).json(result.body);
});

app.patch('/api/profile/:userId', async (req: Request, res: Response) => {
  const result = await updateProfile(String(req.params.userId), req.body);
  res.status(result.status).json(result.body);
});

app.delete('/api/profile/:userId', async (req: Request, res: Response) => {
  const result = await deleteProfile(String(req.params.userId));
  res.status(result.status).json(result.body);
});

// ─── Health Score ─────────────────────────────────────────────────────────────
app.get('/api/health-score/:userId', async (req: Request, res: Response) => {
  const result = await getHealthScore(String(req.params.userId));
  res.status(result.status).json(result.body);
});

// ─── FIRE Planner ─────────────────────────────────────────────────────────────
app.get('/api/fire-roadmap/:userId', async (req: Request, res: Response) => {
  const result = await getFireRoadmap(String(req.params.userId));
  res.status(result.status).json(result.body);
});

// ─── Life Event ───────────────────────────────────────────────────────────────
app.post('/api/life-event/:userId', async (req: Request, res: Response) => {
  const result = await postLifeEvent(String(req.params.userId), req.body);
  res.status(result.status).json(result.body);
});

// ─── Tax Wizard ───────────────────────────────────────────────────────────────
app.post('/api/tax/parse-form16', async (req: Request, res: Response) => {
  const result = await parseForm16Route(req.body.text);
  res.status(result.status).json(result.body);
});

app.post('/api/tax/manual', async (req: Request, res: Response) => {
  const result = await postManualTax(req.body.input, req.body.riskProfile);
  res.status(result.status).json(result.body);
});

app.get('/api/tax/analysis/:userId', async (req: Request, res: Response) => {
  const result = await getTaxAnalysis(String(req.params.userId));
  res.status(result.status).json(result.body);
});

// ─── Couples Planner ──────────────────────────────────────────────────────────
app.post('/api/couples/session', (_req: Request, res: Response) => {
  const result = postCouplesSession();
  res.status(result.status).json(result.body);
});

app.post('/api/couples/session/:code/join', (req: Request, res: Response) => {
  const result = joinCouplesSession(String(req.params.code), req.body.userId);
  res.status(result.status).json(result.body);
});

app.post('/api/couples/analyze', async (req: Request, res: Response) => {
  try {
    const { partner1, partner2 } = req.body;
    if (!partner1 || !partner2) { res.status(400).json({ error: 'partner1 and partner2 are required' }); return; }
    const { optimizeHra, optimizeNps, recommendInsurance, computeCombinedNetWorth, optimizeSipSplit } = require('@ai-money-mentor/couples-planner-service');
    const p1: any = { ...partner1, userId: 'p1', riskProfile: 'moderate', goals: [{ goalId: 'g1', name: 'Retirement', targetAmount: 10000000, targetDate: new Date('2050-01-01') }], insuranceCoverage: { lifeInsuranceCoverAmount: partner1.monthlyIncome * 120, healthInsuranceCoverAmount: 500000 }, createdAt: new Date(), updatedAt: new Date() };
    const p2: any = { ...partner2, userId: 'p2', riskProfile: 'moderate', goals: [{ goalId: 'g2', name: 'Retirement', targetAmount: 10000000, targetDate: new Date('2050-01-01') }], insuranceCoverage: { lifeInsuranceCoverAmount: partner2.monthlyIncome * 120, healthInsuranceCoverAmount: 500000 }, createdAt: new Date(), updatedAt: new Date() };
    const result = {
      combinedNetWorth: computeCombinedNetWorth(p1, p2),
      hraOptimization: optimizeHra(p1, p2),
      npsContributionSplit: optimizeNps(p1, p2),
      sipAllocationSplit: optimizeSipSplit(p1, p2),
      insuranceRecommendation: recommendInsurance(p1, p2),
    };
    res.status(200).json(result);
  } catch(e: any) { res.status(500).json({ error: e.message }); }
});

// ─── Portfolio ────────────────────────────────────────────────────────────────
app.post('/api/portfolio/parse', (req: Request, res: Response) => {
  const result = postPortfolioParse(req.body.text, req.body.password);
  res.status(result.status).json(result.body);
});

app.post('/api/portfolio/analyze', (req: Request, res: Response) => {
  try {
    const portfolio = req.body.portfolio;
    if (!portfolio) { res.status(400).json({ error: 'portfolio is required' }); return; }
    const { portfolioXRayService } = require('@ai-money-mentor/portfolio-xray-service');
    const analysis = portfolioXRayService.analyzePortfolio(portfolio);
    res.status(200).json(analysis);
  } catch(e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Catch-all: serve frontend ────────────────────────────────────────────────
app.get('/{*path}', (_req: Request, res: Response) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

const PORT = process.env.PORT ?? 3000;
app.listen(PORT, () => {
  console.log(`\n🚀 AI Money Mentor running at http://localhost:${PORT}\n`);
});
