let currentUserId = null;
const charts = {};

function inr(n) { return '₹' + Number(n).toLocaleString('en-IN'); }
function pct(n) { return (Number(n) * 100).toFixed(1) + '%'; }

function showTab(name, el) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.getElementById(name).classList.add('active');
  el.classList.add('active');
}

function showRaw(id, data) {
  const el = document.getElementById(id);
  el.classList.remove('hidden');
  el.textContent = JSON.stringify(data, null, 2);
}

function showError(id, msg) {
  const el = document.getElementById(id);
  el.classList.remove('hidden');
  el.style.color = '#e53e3e';
  el.textContent = 'Error: ' + msg;
}

function destroyChart(id) {
  if (charts[id]) { charts[id].destroy(); delete charts[id]; }
}

async function createProfile() {
  const age = +document.getElementById('age').value;
  const income = +document.getElementById('income').value;
  const expenses = +document.getElementById('expenses').value;
  const investments = +document.getElementById('investments').value;
  if (!age || !income || !expenses || !investments) return showError('profile-result', 'Please fill Age, Income, Expenses and Investments.');
  const body = {
    age, monthlyIncome: income, monthlyExpenses: expenses,
    existingInvestmentValue: investments,
    liquidSavings: +document.getElementById('savings').value || 0,
    insuranceCoverage: {
      lifeInsuranceCoverAmount: +document.getElementById('life-ins').value || 0,
      healthInsuranceCoverAmount: +document.getElementById('health-ins').value || 0,
    },
    goals: [{ goalId: 'g' + Date.now(), name: document.getElementById('goal-name').value || 'Retirement', targetAmount: +document.getElementById('goal-amount').value || 10000000, targetDate: (+document.getElementById('goal-year').value || 2050) + '-01-01' }],
    riskProfile: document.getElementById('risk').value,
  };
  try {
    const res = await fetch('/api/profile', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) });
    const data = await res.json();
    if (data.userId) { currentUserId = data.userId; document.getElementById('userId-display').textContent = 'Profile created! ID: ' + currentUserId; }
    showRaw('profile-result', data);
  } catch(e) { showError('profile-result', e.message); }
}

async function getHealthScore() {
  if (!currentUserId) return showError('health-result', 'Create a profile first!');
  try {
    const res = await fetch('/api/health-score/' + currentUserId);
    const data = await res.json();
    if (!data.dimensions) return showRaw('health-result', data);
    document.getElementById('hs-out').classList.remove('hidden');
    const score = data.overallScore;
    const color = score >= 70 ? '#38a169' : score >= 40 ? '#d69e2e' : '#e53e3e';
    document.getElementById('hs-overall').innerHTML = '<div style="text-align:center;margin:16px 0"><div style="font-size:3rem;font-weight:800;color:' + color + '">' + score + '<span style="font-size:1.2rem;color:#718096">/100</span></div><div style="color:#4a5568;font-size:0.9rem;margin-top:4px">Overall Money Health Score</div></div>';
    const dims = data.dimensions;
    const labels = Object.keys(dims).map(k => k.replace(/([A-Z])/g,' $1').trim());
    const scores = Object.values(dims).map(d => d.score);
    destroyChart('hsRadar');
    charts['hsRadar'] = new Chart(document.getElementById('hsRadar'), {
      type: 'radar',
      data: { labels, datasets: [{ label: 'Your Score', data: scores, backgroundColor: 'rgba(26,86,219,0.15)', borderColor: '#1a56db', pointBackgroundColor: '#1a56db', pointRadius: 5 }] },
      options: { scales: { r: { min: 0, max: 100, ticks: { stepSize: 20 } } }, plugins: { legend: { display: false }, title: { display: true, text: 'Financial Health by Dimension' } } }
    });
    const recs = data.recommendations || [];
    const pc = { high: '#e53e3e', medium: '#d69e2e', low: '#38a169' };
    document.getElementById('hs-recs').innerHTML = recs.length ? '<h3 style="margin:16px 0 8px;font-size:0.95rem;color:#1a56db">Recommendations</h3>' + recs.map(r => '<div style="border-left:3px solid ' + (pc[r.priority]||'#718096') + ';padding:8px 12px;margin-bottom:8px;background:#f7fafc;border-radius:0 8px 8px 0;font-size:0.85rem">' + r.text + '</div>').join('') : '';
  } catch(e) { showError('health-result', e.message); }
}

async function getFireRoadmap() {
  if (!currentUserId) return showError('fire-result', 'Create a profile first!');
  try {
    const res = await fetch('/api/fire-roadmap/' + currentUserId);
    const data = await res.json();
    if (!data.months) return showRaw('fire-result', data);
    document.getElementById('fire-out').classList.remove('hidden');
    const step = Math.max(1, Math.floor(data.months.length / 24));
    const months = data.months.filter((_, i) => i % step === 0);
    const mLabels = months.map(m => 'M' + m.month);
    destroyChart('fireEquity');
    charts['fireEquity'] = new Chart(document.getElementById('fireEquity'), {
      type: 'line',
      data: { labels: mLabels, datasets: [
        { label: 'Equity %', data: months.map(m => m.assetAllocation.equityPercent), borderColor: '#1a56db', backgroundColor: 'rgba(26,86,219,0.1)', fill: true, tension: 0.3 },
        { label: 'Debt %', data: months.map(m => m.assetAllocation.debtPercent), borderColor: '#e53e3e', backgroundColor: 'rgba(229,62,62,0.1)', fill: true, tension: 0.3 }
      ]},
      options: { plugins: { title: { display: true, text: 'Asset Allocation Glide Path' } }, scales: { y: { min: 0, max: 100, ticks: { callback: v => v + '%' } } } }
    });
    const sipData = data.months[0].sipAllocations;
    destroyChart('fireSip');
    charts['fireSip'] = new Chart(document.getElementById('fireSip'), {
      type: 'bar',
      data: { labels: sipData.map((_, i) => 'Goal ' + (i+1)), datasets: [{ label: 'Monthly SIP (₹)', data: sipData.map(s => s.monthlyAmount), backgroundColor: '#1a56db' }] },
      options: { plugins: { title: { display: true, text: 'Recommended Monthly SIP per Goal' } }, scales: { y: { ticks: { callback: v => '₹' + v.toLocaleString('en-IN') } } } }
    });
    const gaps = data.insuranceGaps || [];
    document.getElementById('fire-summary').innerHTML =
      '<div class="summary-grid"><div class="summary-card"><div class="sv">' + inr(data.emergencyFundTarget) + '</div><div class="sl">Emergency Fund Target</div></div><div class="summary-card"><div class="sv" style="color:' + (data.emergencyFundGap > 0 ? '#e53e3e' : '#38a169') + '">' + inr(data.emergencyFundGap) + '</div><div class="sl">Emergency Fund Gap</div></div><div class="summary-card"><div class="sv">' + gaps.length + '</div><div class="sl">Insurance Gaps</div></div></div>' +
      (gaps.length ? '<h3 style="margin:16px 0 8px;font-size:0.95rem;color:#e53e3e">Insurance Gaps</h3>' + gaps.map(g => '<div style="background:#fff5f5;border:1px solid #fed7d7;border-radius:8px;padding:10px 14px;margin-bottom:8px;font-size:0.85rem"><strong>' + (g.type === 'life' ? 'Life Insurance' : 'Health Insurance') + '</strong> — Current: ' + inr(g.currentCoverage) + ' | Recommended: ' + inr(g.recommendedCoverage) + ' | Gap: ' + inr(g.gap) + '</div>').join('') : '');
  } catch(e) { showError('fire-result', e.message); }
}

async function analyzeTax() {
  const basic = +document.getElementById('tax-basic').value;
  if (!basic) return showError('tax-result', 'Please enter Basic Salary.');
  const body = { input: { basicSalary: basic, hra: +document.getElementById('tax-hra').value||0, specialAllowance: +document.getElementById('tax-special').value||0, otherAllowances: +document.getElementById('tax-other').value||0, financialYear: document.getElementById('tax-fy').value||'2024-25' } };
  try {
    const res = await fetch('/api/tax/manual', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) });
    const data = await res.json();
    const analysis = data.analysis;
    if (!analysis) return showRaw('tax-result', data);
    document.getElementById('tax-out').classList.remove('hidden');
    destroyChart('taxBar');
    charts['taxBar'] = new Chart(document.getElementById('taxBar'), {
      type: 'bar',
      data: { labels: ['Old Regime', 'New Regime'], datasets: [{ label: 'Tax Liability (₹)', data: [analysis.oldRegimeTax, analysis.newRegimeTax], backgroundColor: [analysis.recommendedRegime==='old'?'#38a169':'#e53e3e', analysis.recommendedRegime==='new'?'#38a169':'#e53e3e'] }] },
      options: { plugins: { title: { display: true, text: 'Recommended: ' + analysis.recommendedRegime.toUpperCase() + ' Regime — Save ' + inr(analysis.regimeSaving) }, legend: { display: false } }, scales: { y: { ticks: { callback: v => '₹' + v.toLocaleString('en-IN') } } } }
    });
    const ud = analysis.unclaimedDeductions || [];
    document.getElementById('tax-deductions').innerHTML = ud.length
      ? '<h3 style="margin:16px 0 8px;font-size:0.95rem;color:#1a56db">Unclaimed Deductions</h3>' + ud.map(d => '<div style="background:#f0fff4;border:1px solid #c6f6d5;border-radius:8px;padding:10px 14px;margin-bottom:8px;font-size:0.85rem"><strong>Section ' + d.section + '</strong> — Max: ' + inr(d.maxEligible) + ' | Claimed: ' + inr(d.currentlyClaimed) + ' | Potential Saving: <span style="color:#38a169;font-weight:700">' + inr(d.potentialSaving) + '</span><div style="margin-top:4px;color:#718096">Top pick: ' + (d.recommendedInvestments[0]&&d.recommendedInvestments[0].name||'-') + '</div></div>').join('')
      : '<div style="color:#38a169;margin-top:12px">You have claimed all available deductions!</div>';
  } catch(e) { showError('tax-result', e.message); }
}

function updateEventFields() {
  const type = document.getElementById('event-type').value;
  const map = {
    bonus: '<label for="event-val1">Bonus Amount (₹)</label><input type="number" id="event-val1" placeholder="e.g. 200000"/>',
    inheritance: '<label for="event-val1">Inheritance Value (₹)</label><input type="number" id="event-val1" placeholder="e.g. 1000000"/><label for="event-val2">Asset Type</label><input type="text" id="event-val2" placeholder="e.g. property"/>',
    marriage: '<label for="event-val1">Partner Monthly Income (₹)</label><input type="number" id="event-val1" placeholder="e.g. 80000"/><label for="event-val2">Partner Age</label><input type="number" id="event-val2" placeholder="e.g. 28"/>',
    new_baby: '<label for="event-val1">Child Birth Year</label><input type="number" id="event-val1" placeholder="e.g. 2025"/>',
  };
  document.getElementById('event-fields').innerHTML = map[type];
}

async function getLifeEventPlan() {
  if (!currentUserId) return showError('event-result', 'Create a profile first!');
  const type = document.getElementById('event-type').value;
  const val1 = +document.getElementById('event-val1').value;
  const val2El = document.getElementById('event-val2');
  const val2 = val2El ? val2El.value : null;
  const detailsMap = { bonus: { bonusAmount: val1 }, inheritance: { inheritanceValue: val1, assetType: val2||'property' }, marriage: { partnerIncome: val1, partnerAge: +val2||28 }, new_baby: { childBirthYear: val1||new Date().getFullYear() } };
  try {
    const res = await fetch('/api/life-event/' + currentUserId, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ type, details: detailsMap[type] }) });
    const data = await res.json();
    if (!data.actions) return showRaw('event-result', data);
    document.getElementById('event-out').classList.remove('hidden');
    const actions = data.actions;
    destroyChart('eventBar');
    charts['eventBar'] = new Chart(document.getElementById('eventBar'), {
      type: 'bar',
      data: { labels: actions.map(a => a.category), datasets: [{ label: 'Priority', data: actions.map(a => actions.length - a.rank + 1), backgroundColor: '#1a56db' }] },
      options: { indexAxis: 'y', plugins: { title: { display: true, text: 'Action Plan Priority' }, legend: { display: false } }, scales: { x: { display: false } } }
    });
    const pc = { 1: '#e53e3e', 2: '#d69e2e', 3: '#38a169' };
    document.getElementById('event-actions').innerHTML = '<h3 style="margin:16px 0 8px;font-size:0.95rem;color:#1a56db">Action Plan</h3>' +
      actions.map(a => '<div style="border-left:4px solid ' + (pc[a.rank]||'#718096') + ';padding:10px 14px;margin-bottom:10px;background:#f7fafc;border-radius:0 8px 8px 0"><div style="font-weight:700;font-size:0.9rem">#' + a.rank + ' ' + a.category + '</div><div style="font-size:0.85rem;margin-top:4px;color:#4a5568">' + a.description + '</div><div style="font-size:0.8rem;margin-top:4px;color:#718096">Impact: ' + a.estimatedImpact + '</div></div>').join('');
  } catch(e) { showError('event-result', e.message); }
}

async function analyzePortfolio() {
  const text = document.getElementById('portfolio-text').value.trim();
  if (!text) return showError('portfolio-result', 'Please paste your portfolio statement.');
  try {
    const parseRes = await fetch('/api/portfolio/parse', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ text }) });
    const parseData = await parseRes.json();
    const portfolio = parseData.portfolio || parseData;
    if (!portfolio.holdings) return showRaw('portfolio-result', parseData);
    const analyzeRes = await fetch('/api/portfolio/analyze', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ portfolio }) });
    const analysis = await analyzeRes.json();
    if (!analysis.fundXirrs) return showRaw('portfolio-result', analysis);
    document.getElementById('pf-out').classList.remove('hidden');
    const holdings = portfolio.holdings;
    destroyChart('pfPie');
    charts['pfPie'] = new Chart(document.getElementById('pfPie'), {
      type: 'doughnut',
      data: { labels: holdings.map(h => h.fundName), datasets: [{ data: holdings.map(h => h.currentValue), backgroundColor: ['#1a56db','#38a169','#d69e2e','#e53e3e','#805ad5','#319795'] }] },
      options: { plugins: { title: { display: true, text: 'Portfolio Allocation' }, tooltip: { callbacks: { label: ctx => ctx.label + ': ' + inr(ctx.raw) } } } }
    });
    const fx = analysis.fundXirrs;
    destroyChart('pfXirr');
    charts['pfXirr'] = new Chart(document.getElementById('pfXirr'), {
      type: 'bar',
      data: { labels: fx.map(f => f.fundName.split(' ').slice(0,3).join(' ')), datasets: [{ label: 'Your XIRR', data: fx.map(f => +(f.xirr*100).toFixed(2)), backgroundColor: '#1a56db' }, { label: 'Benchmark', data: fx.map(f => +(f.benchmarkReturn*100).toFixed(2)), backgroundColor: '#e2e8f0' }] },
      options: { plugins: { title: { display: true, text: 'Fund XIRR vs Benchmark (%)' } }, scales: { y: { ticks: { callback: v => v + '%' } } } }
    });
    const underperf = analysis.underperformers || [];
    const rebalance = (analysis.rebalancingPlan && analysis.rebalancingPlan.actions) || [];
    document.getElementById('pf-summary').innerHTML =
      '<div class="summary-grid"><div class="summary-card"><div class="sv">' + pct(analysis.overallXirr) + '</div><div class="sl">Overall XIRR</div></div><div class="summary-card"><div class="sv">' + pct(analysis.weightedExpenseRatio) + '</div><div class="sl">Expense Ratio</div></div><div class="summary-card"><div class="sv" style="color:#e53e3e">' + inr(analysis.annualCostDragINR) + '</div><div class="sl">Annual Cost Drag</div></div><div class="summary-card"><div class="sv">' + underperf.length + '</div><div class="sl">Underperforming Funds</div></div></div>' +
      (underperf.length ? '<h3 style="margin:16px 0 8px;font-size:0.95rem;color:#e53e3e">Underperforming Funds</h3>' + underperf.map(u => '<div style="background:#fff5f5;border:1px solid #fed7d7;border-radius:8px;padding:10px 14px;margin-bottom:8px;font-size:0.85rem"><strong>' + u.fundName + '</strong> — XIRR: ' + pct(u.xirr) + ' | Benchmark: ' + pct(u.benchmarkReturn) + '</div>').join('') : '') +
      (rebalance.length ? '<h3 style="margin:16px 0 8px;font-size:0.95rem;color:#1a56db">Rebalancing Plan</h3>' + rebalance.map(a => '<div style="background:#ebf4ff;border:1px solid #bee3f8;border-radius:8px;padding:10px 14px;margin-bottom:8px;font-size:0.85rem"><strong>' + a.action.toUpperCase() + '</strong> — ' + a.fundName + '<div style="color:#718096;margin-top:4px">' + a.rationale + '</div></div>').join('') : '');
  } catch(e) { showError('portfolio-result', e.message); }
}

async function analyzeCouples() {
  const p1Age = +document.getElementById('p1-age').value;
  const p1Income = +document.getElementById('p1-income').value;
  const p1Expenses = +document.getElementById('p1-expenses').value;
  const p1Investments = +document.getElementById('p1-investments').value;
  const p2Age = +document.getElementById('p2-age').value;
  const p2Income = +document.getElementById('p2-income').value;
  const p2Expenses = +document.getElementById('p2-expenses').value;
  const p2Investments = +document.getElementById('p2-investments').value;

  if (!p1Age || !p1Income || !p2Age || !p2Income) return showError('couples-result', 'Please fill in both partners\' Age and Income.');

  try {
    const res = await fetch('/api/couples/analyze', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        partner1: { age: p1Age, monthlyIncome: p1Income, monthlyExpenses: p1Expenses||0, existingInvestmentValue: p1Investments||0, liquidSavings: +document.getElementById('p1-savings').value||0 },
        partner2: { age: p2Age, monthlyIncome: p2Income, monthlyExpenses: p2Expenses||0, existingInvestmentValue: p2Investments||0, liquidSavings: +document.getElementById('p2-savings').value||0 }
      })
    });
    const data = await res.json();
    if (!data.combinedNetWorth && data.combinedNetWorth !== 0) return showRaw('couples-result', data);

    document.getElementById('couples-out').classList.remove('hidden');

    // Bar chart — income comparison + combined net worth
    destroyChart('couplesBar');
    charts['couplesBar'] = new Chart(document.getElementById('couplesBar'), {
      type: 'bar',
      data: {
        labels: ['Partner 1 Income', 'Partner 2 Income', 'Combined Net Worth'],
        datasets: [{
          label: 'Amount (₹)',
          data: [p1Income * 12, p2Income * 12, data.combinedNetWorth],
          backgroundColor: ['#1a56db', '#38a169', '#d69e2e']
        }]
      },
      options: {
        plugins: { title: { display: true, text: 'Joint Financial Overview' }, legend: { display: false } },
        scales: { y: { ticks: { callback: v => '₹' + v.toLocaleString('en-IN') } } }
      }
    });

    // Summary cards
    const hra = data.hraOptimization;
    const nps = data.npsContributionSplit;
    const ins = data.insuranceRecommendation;
    document.getElementById('couples-summary').innerHTML =
      '<div class="summary-grid">' +
        '<div class="summary-card"><div class="sv">' + inr(data.combinedNetWorth) + '</div><div class="sl">Combined Net Worth</div></div>' +
        '<div class="summary-card"><div class="sv" style="color:#38a169">' + inr(hra.combinedTaxSaving) + '</div><div class="sl">HRA Tax Saving</div></div>' +
        '<div class="summary-card"><div class="sv" style="color:#38a169">' + inr(nps.combinedTaxSaving) + '</div><div class="sl">NPS Tax Saving</div></div>' +
        '<div class="summary-card"><div class="sv">' + ins.recommendedType.toUpperCase() + '</div><div class="sl">Insurance Recommendation</div></div>' +
      '</div>' +
      '<div class="rec-section">' +
        '<div class="rec-block"><strong>HRA Optimization</strong><br/>Partner 1 Claim: ' + inr(hra.partner1HraClaim) + ' | Partner 2 Claim: ' + inr(hra.partner2HraClaim) + '</div>' +
        '<div class="rec-block"><strong>NPS Contribution Split</strong><br/>Partner 1: ' + inr(nps.partner1Contribution) + '/yr | Partner 2: ' + inr(nps.partner2Contribution) + '/yr</div>' +
        '<div class="rec-block"><strong>Insurance</strong><br/>' + ins.rationale + '</div>' +
      '</div>';
  } catch(e) { showError('couples-result', e.message); }
}
