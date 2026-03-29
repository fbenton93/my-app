import { useState, useMemo, useCallback, useRef } from 'react'
import RetirementPage from './RetirementPage'
import './App.css'

/* ── Formatters ── */
const fmt = (n) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n)

const fmtShort = (n) => {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`
  return fmt(n)
}

/* ── Calculation ── */
function calcGrowth({ principal, rate, years, monthly, periodic, inflationRate, limits }) {
  const r = rate / 100 / 12
  const inf = inflationRate / 100
  const data = []
  let balance = principal
  let totalContributed = principal

  for (let y = 1; y <= years; y++) {
    const effectiveMonthly = limits?.enabled
      ? (limits.startingLimit + (y - 1) * limits.annualIncrease) / 12
      : monthly

    for (let m = 1; m <= 12; m++) {
      const monthIndex = (y - 1) * 12 + m
      balance = balance * (1 + r) + effectiveMonthly
      totalContributed += effectiveMonthly
      if (periodic.enabled && periodic.freqMonths > 0 && monthIndex % periodic.freqMonths === 0) {
        balance += periodic.amount
        totalContributed += periodic.amount
      }
    }
    const nominalBalance = Math.round(balance)
    const realBalance = Math.round(balance / Math.pow(1 + inf, y))
    const contributed = Math.round(totalContributed)
    data.push({
      year: y,
      balance: nominalBalance,
      realBalance,
      contributed,
      gains: nominalBalance - contributed,
      effectiveMonthly: Math.round(effectiveMonthly),
    })
  }
  return data
}

/* ── Number Input ── */
function NumberInput({ label, value, onChange, prefix = '$', min = 0, step = 1, hint }) {
  return (
    <div className="input-group">
      <label>{label}</label>
      {hint && <span className="hint">{hint}</span>}
      <div className="input-wrap">
        {prefix && <span className="prefix">{prefix}</span>}
        <input
          type="number"
          value={value}
          min={min}
          step={step}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>
    </div>
  )
}

/* ── Inflation Dial ── */
const DIAL_CX = 80, DIAL_CY = 82, DIAL_R = 58, START_ANGLE = 135, SWEEP = 270

function polarToCartesian(angle) {
  const rad = (angle * Math.PI) / 180
  return { x: DIAL_CX + DIAL_R * Math.cos(rad), y: DIAL_CY + DIAL_R * Math.sin(rad) }
}

function arcPath(fromAngle, toAngle, sweep) {
  const start = polarToCartesian(fromAngle)
  const end = polarToCartesian(toAngle)
  if (Math.abs(sweep) < 0.01) return ''
  if (Math.abs(sweep - 360) < 0.01) {
    const mid = polarToCartesian(fromAngle + 180)
    return `M ${start.x} ${start.y} A ${DIAL_R} ${DIAL_R} 0 0 1 ${mid.x} ${mid.y} A ${DIAL_R} ${DIAL_R} 0 0 1 ${start.x} ${start.y}`
  }
  return `M ${start.x} ${start.y} A ${DIAL_R} ${DIAL_R} 0 ${sweep > 180 ? 1 : 0} 1 ${end.x} ${end.y}`
}

function InflationDial({ value, onChange, min = 0, max = 10 }) {
  const dragging = useRef(false)
  const svgRef = useRef(null)
  const pct = (value - min) / (max - min)
  const currentAngle = START_ANGLE + pct * SWEEP
  const fillSweep = pct * SWEEP
  const bgPath = arcPath(START_ANGLE, START_ANGLE + SWEEP, SWEEP)
  const fillPath = fillSweep > 0 ? arcPath(START_ANGLE, currentAngle, fillSweep) : ''
  const thumb = polarToCartesian(currentAngle)

  const angleToValue = useCallback((mx, my) => {
    let angle = (Math.atan2(my - DIAL_CY, mx - DIAL_CX) * 180) / Math.PI
    if (angle < 0) angle += 360
    let relative = angle - START_ANGLE
    if (relative < -30) relative += 360
    return min + (Math.max(0, Math.min(SWEEP, relative)) / SWEEP) * (max - min)
  }, [min, max])

  const handlePointerDown = useCallback((e) => {
    e.preventDefault()
    dragging.current = true
    const svg = svgRef.current
    const rect = svg.getBoundingClientRect()
    const scaleX = 160 / rect.width, scaleY = 130 / rect.height
    const onMove = (ev) => {
      if (!dragging.current) return
      const cx = ev.touches ? ev.touches[0].clientX : ev.clientX
      const cy = ev.touches ? ev.touches[0].clientY : ev.clientY
      onChange(Math.round(angleToValue((cx - rect.left) * scaleX, (cy - rect.top) * scaleY) * 10) / 10)
    }
    const onUp = () => { dragging.current = false; window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp) }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    onMove(e)
  }, [angleToValue, onChange])

  const ticks = [0,1,2,3,4,5,6,7,8,9,10].map((v) => {
    const a = START_ANGLE + ((v - min) / (max - min)) * SWEEP
    const rad = (a * Math.PI) / 180
    return { v,
      x1: DIAL_CX + (DIAL_R - 10) * Math.cos(rad), y1: DIAL_CY + (DIAL_R - 10) * Math.sin(rad),
      x2: DIAL_CX + (DIAL_R - 4)  * Math.cos(rad), y2: DIAL_CY + (DIAL_R - 4)  * Math.sin(rad),
    }
  })

  const color = value <= 2 ? 'var(--green)' : value <= 4 ? 'var(--yellow)' : 'var(--red)'
  const hint = value <= 2 ? 'Low — historically below average'
    : value <= 3.5 ? 'Moderate — near historical average'
    : value <= 6 ? 'Elevated — reduces purchasing power significantly'
    : 'High — severe purchasing power erosion'

  return (
    <div className="dial-wrapper">
      <svg ref={svgRef} viewBox="0 0 160 130" className="dial-svg"
        onPointerDown={handlePointerDown} style={{ cursor: 'grab' }}>
        <path d={bgPath} fill="none" stroke="var(--surface-2)" strokeWidth="10" strokeLinecap="round" />
        {fillPath && <path d={fillPath} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 4px ${color}80)`, transition: 'stroke 0.3s' }} />}
        {ticks.map((t) => (
          <line key={t.v} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2}
            stroke={t.v <= value ? color : 'var(--border)'} strokeWidth="1.5" strokeLinecap="round"
            style={{ transition: 'stroke 0.3s' }} />
        ))}
        <circle cx={thumb.x} cy={thumb.y} r="7" fill="var(--surface)" stroke={color} strokeWidth="2.5"
          style={{ filter: `drop-shadow(0 2px 6px ${color}60)`, transition: 'stroke 0.3s' }} />
        <text x={DIAL_CX} y={DIAL_CY - 6} textAnchor="middle" fill="var(--text-h)"
          fontSize="22" fontWeight="700" fontFamily="system-ui, sans-serif">
          {value.toFixed(1)}%
        </text>
        <text x={DIAL_CX} y={DIAL_CY + 12} textAnchor="middle" fill="var(--text)"
          fontSize="9.5" fontFamily="system-ui, sans-serif" letterSpacing="0.04em">INFLATION RATE</text>
        <text x={polarToCartesian(START_ANGLE).x - 4} y={polarToCartesian(START_ANGLE).y + 14}
          textAnchor="middle" fill="var(--text)" fontSize="8.5" fontFamily="system-ui, sans-serif">0%</text>
        <text x={polarToCartesian(START_ANGLE + SWEEP).x + 4} y={polarToCartesian(START_ANGLE + SWEEP).y + 14}
          textAnchor="middle" fill="var(--text)" fontSize="8.5" fontFamily="system-ui, sans-serif">10%</text>
      </svg>
      <p className="dial-hint">{hint}</p>
    </div>
  )
}

/* ── Periodic Contribution Card ── */
function PeriodicCard({ periodic, onChange }) {
  const freqLabel = periodic.freqMonths === 1 ? 'every month'
    : periodic.freqMonths === 12 ? 'every year'
    : `every ${periodic.freqMonths} months`

  return (
    <div className={`periodic-card ${periodic.enabled ? 'enabled' : ''}`}>
      <div className="periodic-title-row">
        <span className="periodic-title">Periodic Contribution</span>
        <button className={`toggle ${periodic.enabled ? 'on' : ''}`}
          onClick={() => onChange({ ...periodic, enabled: !periodic.enabled })}
          aria-label="Toggle periodic contribution">
          <span className="toggle-thumb" />
        </button>
      </div>
      {periodic.enabled && (
        <>
          <p className="periodic-summary">{fmt(periodic.amount)} {freqLabel}</p>
          <div className="periodic-inputs">
            <div className="input-group">
              <label>Amount</label>
              <div className="input-wrap">
                <span className="prefix">$</span>
                <input type="number" min={0} step={500} value={periodic.amount}
                  onChange={(e) => onChange({ ...periodic, amount: Number(e.target.value) })} />
              </div>
            </div>
            <div className="input-group">
              <label>Every (months)</label>
              <div className="input-wrap">
                <span className="prefix">mo</span>
                <input type="number" min={1} max={120} step={1} value={periodic.freqMonths}
                  onChange={(e) => onChange({ ...periodic, freqMonths: Math.max(1, Number(e.target.value)) })} />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

/* ── 401k Limits Card ── */
function LimitsCard({ limits, onChange, years }) {
  const previewYears = [1, 5, 10, 20, 30].filter((y) => y <= years)

  return (
    <div className={`limits-card ${limits.enabled ? 'enabled' : ''}`}>
      <div className="limits-title-row">
        <div className="limits-title-group">
          <span className="limits-title">IRS Limit Schedule</span>
          <span className="limits-subtitle">Contributions follow the annual IRS cap</span>
        </div>
        <button
          className={`toggle ${limits.enabled ? 'on' : ''}`}
          onClick={() => onChange({ ...limits, enabled: !limits.enabled })}
          aria-label="Toggle IRS limit schedule"
        >
          <span className="toggle-thumb" />
        </button>
      </div>

      {limits.enabled && (
        <>
          <div className="limits-inputs">
            <div className="input-group">
              <label>Starting Limit</label>
              <div className="input-wrap">
                <span className="prefix">$</span>
                <input
                  type="number" min={0} step={500} value={limits.startingLimit}
                  onChange={(e) => onChange({ ...limits, startingLimit: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="input-group">
              <label>Annual Increase</label>
              <div className="input-wrap">
                <span className="prefix">+$</span>
                <input
                  type="number" min={0} step={500} value={limits.annualIncrease}
                  onChange={(e) => onChange({ ...limits, annualIncrease: Number(e.target.value) })}
                />
              </div>
            </div>
          </div>

          <div className="limits-preview">
            <div className="limits-preview-header">
              <span>Year</span>
              <span>Annual Cap</span>
              <span>Monthly</span>
            </div>
            {previewYears.map((y) => {
              const annual = limits.startingLimit + (y - 1) * limits.annualIncrease
              return (
                <div key={y} className="limits-preview-row">
                  <span className="preview-year">{y}</span>
                  <span className="preview-annual">{fmt(annual)}</span>
                  <span className="preview-monthly">{fmt(annual / 12)}<span className="preview-mo">/mo</span></span>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

/* ── Account Panel ── */
function AccountPanel({ title, variant, account, onChange, extra }) {
  const set = (field) => (val) => onChange({ [field]: val })
  const limitsActive = account.limits?.enabled

  return (
    <div className={`panel account-panel account-panel--${variant}`}>
      <div className="account-panel-header">
        <span className="account-dot" />
        <h2 className="panel-title">{title}</h2>
      </div>
      <div className="inputs-grid">
        <NumberInput label="Starting Principal" value={account.principal} onChange={set('principal')} step={1000} hint="Current balance" />
        <NumberInput label="Growth Rate" value={account.rate} onChange={set('rate')} prefix="%" step={0.1} hint="Expected annual return" />
        <div className={`input-group span-2 ${limitsActive ? 'field-overridden' : ''}`}>
          <div className="monthly-label-row">
            <label>Monthly Contribution</label>
            {limitsActive && <span className="override-tag">overridden by limit schedule</span>}
          </div>
          <div className="input-wrap">
            <span className="prefix">$</span>
            <input
              type="number" min={0} step={100}
              value={account.monthly}
              disabled={limitsActive}
              onChange={(e) => set('monthly')(Number(e.target.value))}
            />
          </div>
        </div>
      </div>
      <div className="section-divider" />
      <PeriodicCard periodic={account.periodic} onChange={(p) => onChange({ periodic: p })} />
      {extra && <><div className="section-divider" />{extra}</>}
    </div>
  )
}

/* ── Bar Chart ── */
function GrowthBar({ yearData, maxBalance }) {
  const { year, brokerageBalance, k401Balance, realBalance } = yearData
  const combined = brokerageBalance + k401Balance
  const erosion = Math.max(0, combined - realBalance)

  const k401Pct      = (k401Balance      / maxBalance) * 100
  const brokeragePct = (brokerageBalance / maxBalance) * 100
  const erosionPct   = (erosion          / maxBalance) * 100

  const tooltip =
    `Year ${year}\n` +
    `401(k): ${fmt(k401Balance)}\n` +
    `Brokerage: ${fmt(brokerageBalance)}\n` +
    `Combined: ${fmt(combined)}\n` +
    `Real (today's $): ${fmt(realBalance)}`

  return (
    <div className="bar-container" title={tooltip}>
      <div className="bar-track">
        <div className="bar-k401"      style={{ height: `${k401Pct}%` }} />
        <div className="bar-brokerage" style={{ height: `${brokeragePct}%`, bottom: `${k401Pct}%` }} />
        <div className="bar-erosion"   style={{ height: `${erosionPct}%`, bottom: `${k401Pct + brokeragePct}%` }} />
      </div>
      <span className="bar-label">{year}</span>
    </div>
  )
}

/* ── App ── */
export default function App() {
  const [currentAge,    setCurrentAge]    = useState(30)
  const [retirementAge, setRetirementAge] = useState(65)
  const [inflationRate, setInflationRate] = useState(2.5)
  const years = Math.max(1, retirementAge - currentAge)
  const [brokerage, setBrokerage] = useState({
    principal: 10000, rate: 9, monthly: 500,
    periodic: { enabled: false, amount: 5000, freqMonths: 6 },
  })
  const [k401, setK401] = useState({
    principal: 25000, rate: 6, monthly: 800,
    periodic: { enabled: false, amount: 0, freqMonths: 12 },
    limits: { enabled: false, startingLimit: 23500, annualIncrease: 500 },
  })
  const [activeTab, setActiveTab] = useState('chart')
  const [page, setPage] = useState('savings')

  const patchBrokerage = useCallback((updates) => setBrokerage((prev) => ({ ...prev, ...updates })), [])
  const patchK401      = useCallback((updates) => setK401((prev)      => ({ ...prev, ...updates })), [])

  const brokerageData = useMemo(
    () => calcGrowth({ ...brokerage, years, inflationRate }),
    [brokerage, years, inflationRate]
  )
  const k401Data = useMemo(
    () => calcGrowth({ ...k401, years, inflationRate, limits: k401.limits }),
    [k401, years, inflationRate]
  )

  const combined = useMemo(() =>
    brokerageData.map((b, i) => {
      const k = k401Data[i]
      const totalBalance    = b.balance + k.balance
      const totalReal       = b.realBalance + k.realBalance
      const totalContributed = b.contributed + k.contributed
      return {
        year: b.year,
        brokerageBalance: b.balance,
        k401Balance: k.balance,
        balance: totalBalance,
        realBalance: totalReal,
        contributed: totalContributed,
        gains: totalBalance - totalContributed,
      }
    }),
    [brokerageData, k401Data]
  )

  const final = combined[combined.length - 1] ?? { balance: 0, realBalance: 0, contributed: 0, gains: 0, brokerageBalance: 0, k401Balance: 0 }
  const maxBalance = Math.max(...combined.map((d) => d.balance), 1)
  const returnPct = final.contributed > 0 ? ((final.gains / final.contributed) * 100).toFixed(1) : '0.0'
  const erosionPct = final.balance > 0 ? (((final.balance - final.realBalance) / final.balance) * 100).toFixed(0) : '0'

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-inner">
          <div className="logo-mark">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
              <path d="M4 22L10 14L15 18L21 8L24 12" stroke="var(--green)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
              <circle cx="24" cy="12" r="2.5" fill="var(--green)"/>
            </svg>
          </div>
          <div>
            <h1>Compound</h1>
            <p className="subtitle">Investment Growth Calculator</p>
          </div>
          <nav className="header-nav">
            <button className={`nav-tab ${page === 'savings' ? 'active' : ''}`} onClick={() => setPage('savings')}>
              Savings
            </button>
            <button className={`nav-tab ${page === 'retirement' ? 'active' : ''}`} onClick={() => setPage('retirement')}>
              Retirement Income
              {final.balance > 0 && <span className="nav-badge">{fmtShort(final.balance)}</span>}
            </button>
          </nav>
        </div>
      </header>

      {page === 'retirement' ? (
        <RetirementPage
          brokerageFinal={brokerageData[brokerageData.length - 1]}
          k401Final={k401Data[k401Data.length - 1]}
          retirementAge={retirementAge}
        />
      ) : null}

      <main className="layout" style={{ display: page === 'savings' ? undefined : 'none' }}>
        {/* ── Sidebar ── */}
        <aside className="inputs-panel">
          {/* Shared assumptions */}
          <div className="panel shared-panel">
            <h2 className="panel-title">Shared Assumptions</h2>
            <div className="inputs-grid">
              <NumberInput label="Current Age"    value={currentAge}    onChange={setCurrentAge}    prefix="Age" min={1}  max={99} step={1} />
              <NumberInput label="Retirement Age" value={retirementAge} onChange={setRetirementAge} prefix="Age" min={2}  max={99} step={1} />
            </div>
            <div className="age-horizon-pill">
              {years} year{years !== 1 ? 's' : ''} until retirement
            </div>
            <div className="section-divider" />
            <InflationDial value={inflationRate} onChange={setInflationRate} />
          </div>

          {/* Brokerage */}
          <AccountPanel title="Brokerage" variant="brokerage" account={brokerage} onChange={patchBrokerage} />

          {/* 401(k) */}
          <AccountPanel
            title="401(k)"
            variant="k401"
            account={k401}
            onChange={patchK401}
            extra={
              <LimitsCard
                limits={k401.limits}
                onChange={(l) => patchK401({ limits: l })}
                years={years}
              />
            }
          />
        </aside>

        {/* ── Results ── */}
        <section className="results-section">
          {/* Summary cards */}
          <div className="summary-cards">
            <div className="card card-main">
              <span className="card-label">Combined Portfolio</span>
              <span className="card-value">{fmt(final.balance)}</span>
              <div className="card-real-row">
                <span className="card-real-label">Today's dollars</span>
                <span className="card-real-value">{fmt(final.realBalance)}</span>
              </div>
              <span className="card-badge">+{returnPct}% total return</span>
            </div>
            <div className="card">
              <span className="card-label">Total Gains</span>
              <span className="card-value gain">{fmt(final.gains)}</span>
              <span className="card-sub">Inflation erodes ~{erosionPct}% of nominal value</span>
            </div>
            <div className="card card-brokerage">
              <span className="card-label">Brokerage</span>
              <span className="card-value blue">{fmt(final.brokerageBalance)}</span>
              <span className="card-sub">@ {brokerage.rate}% annual return</span>
            </div>
            <div className="card card-k401">
              <span className="card-label">401(k)</span>
              <span className="card-value purple">{fmt(final.k401Balance)}</span>
              <span className="card-sub">@ {k401.rate}% annual return</span>
            </div>
          </div>

          {/* Tabs */}
          <div className="tabs">
            <button className={activeTab === 'chart' ? 'tab active' : 'tab'} onClick={() => setActiveTab('chart')}>Chart</button>
            <button className={activeTab === 'table' ? 'tab active' : 'tab'} onClick={() => setActiveTab('table')}>Year-by-Year</button>
          </div>

          {activeTab === 'chart' && (
            <div className="panel chart-panel">
              <div className="chart-legend">
                <span><span className="legend-dot k401" /> 401(k)</span>
                <span><span className="legend-dot brokerage" /> Brokerage</span>
                <span><span className="legend-dot erosion" /> Inflation Erosion</span>
              </div>
              <div className="chart-area">
                {combined.map((d) => (
                  <GrowthBar key={d.year} yearData={d} maxBalance={maxBalance} />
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
                    <th>Brokerage</th>
                    <th>401(k)</th>
                    <th>Combined</th>
                    <th>Real Value</th>
                    <th>Gains</th>
                    <th>Return</th>
                  </tr>
                </thead>
                <tbody>
                  {combined.map((d) => (
                    <tr key={d.year}>
                      <td className="year-cell">{d.year}</td>
                      <td className="blue-cell">{fmt(d.brokerageBalance)}</td>
                      <td className="purple-cell">{fmt(d.k401Balance)}</td>
                      <td className="balance-cell">{fmt(d.balance)}</td>
                      <td className="real-cell">{fmt(d.realBalance)}</td>
                      <td className="gain-cell">{fmt(d.gains)}</td>
                      <td className="pct-cell">
                        {d.contributed > 0 ? `+${((d.gains / d.contributed) * 100).toFixed(1)}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
