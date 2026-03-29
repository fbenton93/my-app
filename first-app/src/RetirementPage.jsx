import { useState, useMemo } from 'react'

/* ── Formatters ── */
const fmt = (n) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n)
const fmtShort = (n) => {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`
  return fmt(n)
}

/* ── Withdrawal calculation ── */
function calcWithdrawal({
  k401Balance, k401Contributed,
  brokerageBalance, brokerageContributed,
  ordinaryRate, cgRate, ssMonthly,
  retirementYears, growthRate, targetAnnualSpend,
}) {
  const total = k401Balance + brokerageBalance
  if (total === 0) return null

  const r = growthRate / 100
  const ssAnnual = ssMonthly * 12

  // Brokerage cost basis vs. gains
  const brokerageGains = Math.max(0, brokerageBalance - brokerageContributed)
  const gainsRatio = brokerageBalance > 0 ? brokerageGains / brokerageBalance : 0

  // After-tax rate per dollar withdrawn from each account
  const rate401k     = 1 - ordinaryRate / 100
  const rateBrokerage = 1 - gainsRatio * (cgRate / 100)  // cost basis untaxed

  // Portfolio weights
  const w401k      = k401Balance / total
  const wBrokerage = brokerageBalance / total

  // Blended after-tax rate across the whole portfolio
  const blendedRate = w401k * rate401k + wBrokerage * rateBrokerage

  // 4% rule reference (gross → net)
  const gross4Pct  = total * 0.04
  const safeNet4Pct = Math.round(gross4Pct * blendedRate + ssAnnual)

  // Spending target
  const spend          = (targetAnnualSpend !== null && targetAnnualSpend !== '') ? Number(targetAnnualSpend) : safeNet4Pct
  const portfolioNeed  = Math.max(0, spend - ssAnnual)
  const grossWithdrawal = blendedRate > 0 ? portfolioNeed / blendedRate : 0
  const annualTax      = grossWithdrawal - portfolioNeed

  // Per-account breakdown
  const gross401k      = grossWithdrawal * w401k
  const grossBrokerage = grossWithdrawal * wBrokerage
  const tax401k        = gross401k * (ordinaryRate / 100)
  const taxBrokerage   = grossBrokerage * gainsRatio * (cgRate / 100)
  const net401k        = gross401k - tax401k
  const netBrokerage   = grossBrokerage - taxBrokerage

  // Drawdown simulation
  let k401Bal = k401Balance
  let brokerageBal = brokerageBalance
  const data = []
  let ranOutYear = null

  for (let y = 1; y <= retirementYears; y++) {
    k401Bal      = k401Bal      * (1 + r) - Math.min(gross401k,      k401Bal      * (1 + r))
    brokerageBal = brokerageBal * (1 + r) - Math.min(grossBrokerage, brokerageBal * (1 + r))
    k401Bal      = Math.max(0, k401Bal)
    brokerageBal = Math.max(0, brokerageBal)

    const totalBal = k401Bal + brokerageBal
    if (totalBal <= 0 && ranOutYear === null) ranOutYear = y

    data.push({
      year: y,
      k401Bal:      Math.round(k401Bal),
      brokerageBal: Math.round(brokerageBal),
      total:        Math.round(totalBal),
    })

    if (totalBal <= 0) break
  }

  return {
    data,
    spend:            Math.round(spend),
    grossWithdrawal:  Math.round(grossWithdrawal),
    portfolioNeed:    Math.round(portfolioNeed),
    annualTax:        Math.round(annualTax),
    safeNet4Pct,
    gross401k:        Math.round(gross401k),
    grossBrokerage:   Math.round(grossBrokerage),
    tax401k:          Math.round(tax401k),
    taxBrokerage:     Math.round(taxBrokerage),
    net401k:          Math.round(net401k),
    netBrokerage:     Math.round(netBrokerage),
    ssAnnual:         Math.round(ssAnnual),
    blendedRate,
    gainsRatio,
    ranOutYear,
    total,
  }
}

/* ── Number Input ── */
function NumberInput({ label, value, onChange, prefix = '$', min = 0, step = 1, hint, disabled }) {
  return (
    <div className={`input-group ${disabled ? 'field-overridden' : ''}`}>
      <label>{label}</label>
      {hint && <span className="hint">{hint}</span>}
      <div className="input-wrap">
        {prefix && <span className="prefix">{prefix}</span>}
        <input
          type="number"
          value={value}
          min={min}
          step={step}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>
    </div>
  )
}

/* ── Drawdown bar ── */
function DrawdownBar({ yearData, maxBalance, ranOutYear }) {
  const { year, k401Bal, brokerageBal, total } = yearData
  const k401Pct      = (k401Bal      / maxBalance) * 100
  const brokeragePct = (brokerageBal / maxBalance) * 100
  const depleted = total <= 0

  const tooltip =
    `Year ${year}\n` +
    `401(k): ${fmt(k401Bal)}\n` +
    `Brokerage: ${fmt(brokerageBal)}\n` +
    `Total: ${fmt(total)}`

  return (
    <div className={`bar-container ${depleted ? 'bar-depleted' : ''}`} title={tooltip}>
      <div className="bar-track">
        {!depleted && <>
          <div className="bar-k401"      style={{ height: `${k401Pct}%` }} />
          <div className="bar-brokerage" style={{ height: `${brokeragePct}%`, bottom: `${k401Pct}%` }} />
        </>}
        {depleted && <div className="bar-empty-marker" />}
      </div>
      <span className="bar-label">{year}</span>
    </div>
  )
}

/* ── Tax meter ── */
function TaxMeter({ grossPortfolio, annualTax }) {
  const pct = grossPortfolio > 0 ? (annualTax / grossPortfolio) * 100 : 0
  return (
    <div className="tax-meter">
      <div className="tax-meter-track">
        <div className="tax-meter-fill" style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <span className="tax-meter-label">{pct.toFixed(1)}% effective tax on portfolio withdrawals</span>
    </div>
  )
}

/* ── Retirement Page ── */
export default function RetirementPage({ brokerageFinal, k401Final, retirementAge = 65 }) {
  const [ordinaryRate,   setOrdinaryRate]   = useState(22)
  const [cgRate,         setCgRate]         = useState(15)
  const [ssMonthly,      setSsMonthly]      = useState(0)
  const [lifeExpectancy, setLifeExpectancy] = useState(90)
  const [growthRate,     setGrowthRate]     = useState(5)
  const [spendInput,     setSpendInput]     = useState('')
  const [activeTab,      setActiveTab]      = useState('chart')

  const retirementYears = Math.max(1, lifeExpectancy - retirementAge)

  const result = useMemo(() => calcWithdrawal({
    k401Balance:          k401Final?.balance      ?? 0,
    k401Contributed:      k401Final?.contributed  ?? 0,
    brokerageBalance:     brokerageFinal?.balance     ?? 0,
    brokerageContributed: brokerageFinal?.contributed ?? 0,
    ordinaryRate, cgRate, ssMonthly, retirementYears, growthRate,
    targetAnnualSpend: spendInput !== '' ? Number(spendInput) : null,
  }), [k401Final, brokerageFinal, ordinaryRate, cgRate, ssMonthly, retirementYears, growthRate, spendInput])

  if (!result) {
    return (
      <main className="layout">
        <div className="panel empty-state">
          <p>No savings data yet. Configure your accounts on the Savings page first.</p>
        </div>
      </main>
    )
  }

  const { data, spend, grossWithdrawal, annualTax, safeNet4Pct,
    gross401k, grossBrokerage, tax401k, taxBrokerage, net401k, netBrokerage,
    ssAnnual, blendedRate, gainsRatio, ranOutYear, total } = result

  const maxBalance     = Math.max(...data.map((d) => d.total), total, 1)
  const lastsAge       = ranOutYear ? retirementAge + ranOutYear : null
  const lastsLabel     = lastsAge ? `Age ${lastsAge}` : `Age ${lifeExpectancy}+`
  const lastsColor     = !ranOutYear ? 'gain' : ranOutYear >= retirementYears * 0.8 ? 'yellow' : 'red'
  const effectiveTaxPct = grossWithdrawal > 0 ? ((annualTax / grossWithdrawal) * 100).toFixed(1) : '0.0'
  const usingDefault   = spendInput === ''

  return (
    <main className="layout">
      {/* ── Sidebar ── */}
      <aside className="inputs-panel">

        {/* Portfolio at retirement */}
        <div className="panel">
          <h2 className="panel-title">Starting Portfolio</h2>
          <div className="retirement-portfolio-cards">
            <div className="portfolio-mini-card purple-card">
              <span className="mini-label">401(k)</span>
              <span className="mini-value">{fmt(k401Final?.balance ?? 0)}</span>
            </div>
            <div className="portfolio-mini-card blue-card">
              <span className="mini-label">Brokerage</span>
              <span className="mini-value">{fmt(brokerageFinal?.balance ?? 0)}</span>
            </div>
          </div>
          <div className="portfolio-total-row">
            <span>Combined</span>
            <span className="portfolio-total-value">{fmt(total)}</span>
          </div>
        </div>

        {/* Tax & Income */}
        <div className="panel">
          <h2 className="panel-title">Tax & Income</h2>
          <div className="inputs-grid">
            <NumberInput
              label="Income Tax Rate" value={ordinaryRate} onChange={setOrdinaryRate}
              prefix="%" step={1} hint="Federal + state on 401(k)"
            />
            <NumberInput
              label="Capital Gains Rate" value={cgRate} onChange={setCgRate}
              prefix="%" step={1} hint="On brokerage gains"
            />
          </div>
          <div className="section-divider" />
          <NumberInput
            label="Social Security" value={ssMonthly} onChange={setSsMonthly}
            step={100} hint="Monthly benefit (simplified as tax-free)"
          />
        </div>

        {/* Retirement settings */}
        <div className="panel">
          <h2 className="panel-title">Retirement Settings</h2>
          <div className="inputs-grid">
            <NumberInput
              label="Life Expectancy" value={lifeExpectancy} onChange={setLifeExpectancy}
              prefix="Age" min={retirementAge + 1} max={120} step={1} hint="Drawdown end point"
            />
            <NumberInput
              label="Portfolio Growth" value={growthRate} onChange={setGrowthRate}
              prefix="%" step={0.5} hint="Conservative in-retirement rate"
            />
          </div>
          <div className="age-horizon-pill">
            Age {retirementAge} → {lifeExpectancy} &nbsp;·&nbsp; {retirementYears} year{retirementYears !== 1 ? 's' : ''} in retirement
          </div>
          <div className="section-divider" />
          <div className="spend-input-group">
            <div className="monthly-label-row">
              <label>Annual Spending Target</label>
              {usingDefault && <span className="override-tag">4% rule</span>}
            </div>
            <span className="hint">After-tax, per year. Leave blank to use 4% rule.</span>
            <div className="input-wrap" style={{ marginTop: '6px' }}>
              <span className="prefix">$</span>
              <input
                type="number" min={0} step={1000}
                value={spendInput}
                placeholder={fmt(safeNet4Pct).replace('$', '').replace(',', ',')}
                onChange={(e) => setSpendInput(e.target.value)}
              />
            </div>
            {spendInput !== '' && (
              <button className="clear-spend" onClick={() => setSpendInput('')}>
                Reset to 4% rule
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* ── Results ── */}
      <section className="results-section">

        {/* Summary cards */}
        <div className="summary-cards">
          <div className="card card-main">
            <span className="card-label">After-Tax Annual Income</span>
            <span className="card-value">{fmt(spend)}</span>
            <span className="card-sub">{fmt(Math.round(spend / 12))}/mo take-home</span>
            <span className="card-badge">{returnBadgePct(spend, safeNet4Pct)}</span>
          </div>
          <div className="card">
            <span className="card-label">Annual Tax Obligation</span>
            <span className="card-value" style={{ color: 'var(--red)' }}>{fmt(annualTax)}</span>
            <span className="card-sub">{effectiveTaxPct}% effective rate on withdrawals</span>
          </div>
          <div className="card">
            <span className="card-label">Portfolio Lasts</span>
            <span className={`card-value ${lastsColor}`}>{lastsLabel}</span>
            <span className="card-sub">
              {lastsAge ? `Depleted at age ${lastsAge} (year ${ranOutYear})` : `Outlasts to age ${lifeExpectancy}`}
            </span>
          </div>
          <div className="card">
            <span className="card-label">4% Rule Benchmark</span>
            <span className="card-value secondary">{fmt(safeNet4Pct)}</span>
            <span className="card-sub">Sustainable annual income estimate</span>
          </div>
        </div>

        {/* Tax breakdown */}
        <div className="panel tax-breakdown-panel">
          <h2 className="panel-title">Annual Income Breakdown</h2>
          <TaxMeter grossPortfolio={grossWithdrawal} annualTax={annualTax} />

          <div className="breakdown-table">
            <div className="breakdown-header">
              <span>Source</span>
              <span>Gross</span>
              <span>Tax</span>
              <span>Net</span>
            </div>

            <div className="breakdown-row">
              <div className="breakdown-source">
                <span className="source-dot-sm" style={{ background: 'var(--purple)' }} />
                <div>
                  <div className="source-name">401(k) Withdrawal</div>
                  <div className="source-note">{ordinaryRate}% ordinary income tax</div>
                </div>
              </div>
              <span className="breakdown-gross">{fmt(gross401k)}</span>
              <span className="breakdown-tax">−{fmt(tax401k)}</span>
              <span className="breakdown-net">{fmt(net401k)}</span>
            </div>

            <div className="breakdown-row">
              <div className="breakdown-source">
                <span className="source-dot-sm" style={{ background: 'var(--blue)' }} />
                <div>
                  <div className="source-name">Brokerage Withdrawal</div>
                  <div className="source-note">
                    {cgRate}% cap gains on {(gainsRatio * 100).toFixed(0)}% gains,
                    rest is cost basis
                  </div>
                </div>
              </div>
              <span className="breakdown-gross">{fmt(grossBrokerage)}</span>
              <span className="breakdown-tax">−{fmt(taxBrokerage)}</span>
              <span className="breakdown-net">{fmt(netBrokerage)}</span>
            </div>

            {ssAnnual > 0 && (
              <div className="breakdown-row">
                <div className="breakdown-source">
                  <span className="source-dot-sm" style={{ background: 'var(--green)' }} />
                  <div>
                    <div className="source-name">Social Security</div>
                    <div className="source-note">Simplified as tax-free here</div>
                  </div>
                </div>
                <span className="breakdown-gross">{fmt(ssAnnual)}</span>
                <span className="breakdown-tax">—</span>
                <span className="breakdown-net" style={{ color: 'var(--green)' }}>{fmt(ssAnnual)}</span>
              </div>
            )}

            <div className="breakdown-total-row">
              <span>Total Annual Income</span>
              <span>{fmt(grossWithdrawal + ssAnnual)}</span>
              <span style={{ color: 'var(--red)' }}>−{fmt(annualTax)}</span>
              <span style={{ color: 'var(--green)', fontWeight: 700 }}>{fmt(spend)}</span>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="tabs">
          <button className={activeTab === 'chart' ? 'tab active' : 'tab'} onClick={() => setActiveTab('chart')}>
            Drawdown Chart
          </button>
          <button className={activeTab === 'table' ? 'tab active' : 'tab'} onClick={() => setActiveTab('table')}>
            Year-by-Year
          </button>
        </div>

        {activeTab === 'chart' && (
          <div className="panel chart-panel">
            <div className="chart-legend">
              <span><span className="legend-dot k401" /> 401(k)</span>
              <span><span className="legend-dot brokerage" /> Brokerage</span>
              {ranOutYear && <span className="depletion-legend">Portfolio depleted at year {ranOutYear}</span>}
            </div>
            <div className="chart-area">
              {data.map((d) => (
                <DrawdownBar key={d.year} yearData={d} maxBalance={maxBalance} ranOutYear={ranOutYear} />
              ))}
            </div>
            <div className="chart-axis">
              <span>{fmtShort(0)}</span>
              <span>{fmtShort(maxBalance / 2)}</span>
              <span>{fmtShort(maxBalance)}</span>
            </div>
          </div>
        )}

        {activeTab === 'table' && (
          <div className="panel table-panel">
            <table>
              <thead>
                <tr>
                  <th>Year</th>
                  <th>401(k)</th>
                  <th>Brokerage</th>
                  <th>Combined</th>
                  <th>Withdrawn (Gross)</th>
                  <th>After-Tax Income</th>
                </tr>
              </thead>
              <tbody>
                <tr className="table-start-row">
                  <td className="year-cell">0</td>
                  <td className="purple-cell">{fmt(k401Final?.balance ?? 0)}</td>
                  <td className="blue-cell">{fmt(brokerageFinal?.balance ?? 0)}</td>
                  <td className="balance-cell">{fmt(total)}</td>
                  <td>—</td>
                  <td>—</td>
                </tr>
                {data.map((d) => (
                  <tr key={d.year} className={d.total <= 0 ? 'row-depleted' : ''}>
                    <td className="year-cell">{d.year}</td>
                    <td className="purple-cell">{fmt(d.k401Bal)}</td>
                    <td className="blue-cell">{fmt(d.brokerageBal)}</td>
                    <td className="balance-cell">{d.total > 0 ? fmt(d.total) : <span style={{ color: 'var(--red)' }}>Depleted</span>}</td>
                    <td>{fmt(grossWithdrawal)}</td>
                    <td className="gain-cell">{fmt(spend)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  )
}

/* ── Helper ── */
function returnBadgePct(spend, safeNet4Pct) {
  if (safeNet4Pct === 0) return '—'
  const diff = ((spend - safeNet4Pct) / safeNet4Pct * 100)
  const sign = diff >= 0 ? '+' : ''
  return `${sign}${diff.toFixed(0)}% vs 4% rule`
}
