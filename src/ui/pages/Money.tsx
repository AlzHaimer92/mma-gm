import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatMoney } from '@core/types/common';
import {
  EXPENSE_LABEL,
  INCOME_LABEL,
  ledger,
  managerFor,
  sponsorsFor,
  summarize,
  type ExpenseKind,
  type IncomeKind,
} from '@core/world/finance';
import {
  acquireHousing,
  buyCar,
  CAR_CATALOG,
  carQuote,
  COUNTRY_ECONOMY_PROFILES,
  economyProfileForCountry,
  HOUSING_CATALOG,
  housingQuote,
  monthlyLifestyleCost,
  OPTIONAL_CAREER_EXPENSES,
  purchaseCareerExpense,
  relocateFighter,
  repairHousing,
  sellCar,
  sellOwnedHousing,
  serviceCar,
} from '@core/world/lifestyle';
import { KeyValues, Notice, Panel, Tabs } from '../components';
import { useGame } from '../store';

/**
 * Money.
 *
 * Financial systems only. Sponsorship, representation and compliance used to live here and
 * have moved to their own pages: their money still lands in this ledger, but managing them
 * is not a financial task.
 *
 * Every figure is simulated. Real fighter pay is not public and nothing here is presented
 * as reported.
 */
export function MoneyPage() {
  const save = useGame((s) => s.save)!;
  const mutate = useGame((s) => s.mutate);
  const showToast = useGame((s) => s.showToast);
  const [tab, setTab] = useState('overview');
  const [carMode, setCarMode] = useState<'new' | 'used'>('new');

  const meId = save.player.fighterId;
  const me = meId ? save.fighters[meId] : null;
  if (!me) {
    return (
      <div className="page">
        <Notice kind="warn">This page is for a fighter career. Coach Mode finances are on the gym page.</Notice>
      </div>
    );
  }

  const finance = summarize(save, me.id);
  const entries = ledger(save)
    .filter((e) => e.fighterId === me.id)
    .slice(-80)
    .reverse();
  const activeSponsors = sponsorsFor(save, me.id).filter((s) => s.status === 'active');
  const manager = managerFor(save, me.id);
  const sponsorIncome = finance.incomeByKind.find((r) => r.kind === 'sponsorship')?.amount ?? 0;
  const commission = finance.expenseByKind.find((r) => r.kind === 'manager-commission')?.amount ?? 0;
  const amateur = Boolean(me.circuit?.endsWith(':am'));
  // An overdrawn fighter has no runway at all, not a negative number of months.
  const runway = finance.cash <= 0 ? 'None, in debt' : `${finance.runwayMonths} months`;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Money</h1>
        <span className="sub">{formatDate(save.date)} · every figure here is simulated</span>
      </div>

      <Tabs
        tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'housing', label: 'Housing' },
          { key: 'vehicles', label: 'Vehicles' },
          { key: 'actions', label: 'Career expenses' },
          { key: 'relocation', label: 'Relocation' },
          { key: 'ledger', label: 'Ledger' },
          { key: 'earnings', label: 'Earnings' },
          { key: 'expenses', label: 'Expenses' },
          { key: 'forecast', label: 'Forecast' },
        ]}
        active={tab}
        onChange={setTab}
      />

      <p className="small dim">
        Sponsorship is managed on <Link to="/sponsors">Sponsors</Link>, representation on{' '}
        <Link to="/management">Management</Link>, and anti-doping on <Link to="/compliance">Compliance</Link>. Money
        from all of them still appears here.
      </p>

      {tab === 'overview' && (
        <div className="grid c2">
          <Panel title="Where you stand">
            <KeyValues
              rows={[
                ['Cash', formatMoney(finance.cash)],
                ['Career earnings', formatMoney(finance.careerEarnings)],
                ['Career expenses', formatMoney(finance.careerExpenses)],
                ['Net worth estimate', formatMoney(finance.netWorthEstimate)],
                ['Debt', finance.debt > 0 ? formatMoney(finance.debt) : 'None'],
                ['Monthly outgoings', formatMoney(finance.monthlyExpenses)],
                ['Housing & vehicles upkeep', formatMoney(monthlyLifestyleCost(me))],
                ['Residence (nationality)', `${me.residenceCountry ?? me.country} (${me.country})`],
                ['Runway', runway],
                ['Financial pressure', finance.pressure],
                ['Retirement security', finance.retirementSecurity],
              ]}
            />
            {finance.pressure === 'in trouble' &&
              (amateur ? (
                // Amateur bouts pay nothing and amateurs cannot take sponsorship, so telling one that
                // another fight or a sponsor would help pointed at two things they cannot do.
                <Notice kind="warn">
                  Amateur bouts pay nothing, so money stays tight until you turn professional. Costs are kept low while
                  you build the amateur record.
                </Notice>
              ) : (
                <Notice kind="bad">You are spending more than you bring in. Another fight or a sponsor would help.</Notice>
              ))}
          </Panel>

          <Panel title="What is coming in">
            <KeyValues
              rows={[
                ['Active sponsors', activeSponsors.length === 0 ? 'None' : `${activeSponsors.length}`],
                ['Sponsor income to date', formatMoney(sponsorIncome)],
                ['Manager', manager ? `${manager.name} at ${manager.commissionPct} percent` : 'Unrepresented'],
                ['Commission paid to date', formatMoney(commission)],
                ['Last purse', me.lastPurse ? formatMoney(me.lastPurse) : 'No fight yet'],
              ]}
            />
            <p className="small faint mt">
              Every figure here moves through the ledger, so cash, career totals and the breakdown below can only
              change when money actually changes hands. The ledger list keeps recent detail; the totals keep the
              whole career.
            </p>
          </Panel>
        </div>
      )}

      {(tab === 'earnings' || tab === 'expenses') && (
        <Panel title={tab === 'earnings' ? 'Where the money comes from' : 'Where the money goes'}>
          {(tab === 'earnings' ? finance.incomeByKind : finance.expenseByKind).length === 0 ? (
            <p className="dim">Nothing recorded yet. The first purse will start the ledger.</p>
          ) : (
            <table>
              <tbody>
                {(tab === 'earnings' ? finance.incomeByKind : finance.expenseByKind).map((row) => (
                  <tr key={row.kind}>
                    <td>
                      {tab === 'earnings'
                        ? INCOME_LABEL[row.kind as IncomeKind]
                        : EXPENSE_LABEL[row.kind as ExpenseKind]}
                    </td>
                    <td className="num">{formatMoney(row.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      )}

      {tab === 'forecast' && (
        <Panel title="Forecast">
          <KeyValues
            rows={[
              ['Monthly outgoings', formatMoney(finance.monthlyExpenses)],
              ['Housing & vehicles upkeep', formatMoney(monthlyLifestyleCost(me))],
              ['Cash now', formatMoney(finance.cash)],
              ['Months covered', runway],
              ['Pressure', finance.pressure],
              ['Retirement security', finance.retirementSecurity],
            ]}
          />
          <p className="small dim mt">
            The forecast assumes no further fight income. A booked fight changes it substantially, which is the point:
            a fighter who is not fighting is spending.
          </p>
        </Panel>
      )}

      {tab === 'housing' && (() => {
        const residence = me.residenceCountry ?? me.country;
        const prof = economyProfileForCountry(residence);
        return (
          <div className="grid c2">
            <Panel title="Current housing">
              {me.housing ? (
                <>
                  <KeyValues
                    rows={[
                      ['Property', `${me.housing.label} (${me.housing.tenure === 'own' ? 'Owned' : 'Rented'})`],
                      ['Location', me.housing.country],
                      ['Monthly rent', me.housing.monthlyRent > 0 ? formatMoney(me.housing.monthlyRent) : 'None'],
                      ['Monthly upkeep', formatMoney(me.housing.monthlyUpkeep)],
                      ['Estimated value', me.housing.tenure === 'own' ? formatMoney(me.housing.estimatedValue) : 'N/A'],
                      ['Condition', `${me.housing.condition}/100`],
                    ]}
                  />
                  <div className="row mt">
                    <button
                      className="small"
                      disabled={me.housing.condition >= 98}
                      onClick={() => {
                        const res = mutate((s) => {
                          const f = s.player.fighterId ? s.fighters[s.player.fighterId] : null;
                          return f ? repairHousing(s, f) : null;
                        });
                        if (res) showToast(res.message, res.ok ? 'good' : 'bad');
                      }}
                    >
                      Repair / maintain
                    </button>
                    <button
                      className="small"
                      onClick={() => {
                        const res = mutate((s) => {
                          const f = s.player.fighterId ? s.fighters[s.player.fighterId] : null;
                          return f ? sellOwnedHousing(s, f) : null;
                        });
                        if (res) showToast(res.message, res.ok ? 'good' : 'bad');
                      }}
                    >
                      {me.housing.tenure === 'own' ? 'Sell property' : 'End lease'}
                    </button>
                  </div>
                </>
              ) : (
                <p className="dim">Using default baseline housing in {residence}. Pick a tier to rent or buy.</p>
              )}
              <p className="small faint mt">
                Prices are adjusted for {residence} (cost index {prof.costIndex.toFixed(2)}, all values shown in EUR).
              </p>
            </Panel>

            <Panel title={`Housing market (${residence})`}>
              <table>
                <thead>
                  <tr>
                    <th>Tier</th>
                    <th className="num">Rent/mo</th>
                    <th className="num">Buy</th>
                    <th className="num">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {HOUSING_CATALOG.map((h) => {
                    const q = housingQuote(h.id, residence);
                    const isCurrent = me.housing?.tierId === h.id && me.housing.country === residence;
                    return (
                      <tr key={h.id}>
                        <td>
                          <strong>{h.label}</strong>
                          <div className="small faint">{h.description}</div>
                        </td>
                        <td className="num nowrap">{formatMoney(q.monthlyRent)}</td>
                        <td className="num nowrap">{formatMoney(q.buyPrice)}</td>
                        <td className="num nowrap">
                          <button
                            className="small"
                            disabled={isCurrent && me.housing?.tenure === 'rent'}
                            onClick={() => {
                              const res = mutate((s) => {
                                const f = s.player.fighterId ? s.fighters[s.player.fighterId] : null;
                                return f ? acquireHousing(s, f, h.id, 'rent') : null;
                              });
                              if (res) showToast(res.message, res.ok ? 'good' : 'bad');
                            }}
                          >
                            Rent
                          </button>{' '}
                          <button
                            className="small primary"
                            disabled={isCurrent && me.housing?.tenure === 'own'}
                            onClick={() => {
                              const res = mutate((s) => {
                                const f = s.player.fighterId ? s.fighters[s.player.fighterId] : null;
                                return f ? acquireHousing(s, f, h.id, 'own') : null;
                              });
                              if (res) showToast(res.message, res.ok ? 'good' : 'bad');
                            }}
                          >
                            Buy
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Panel>
          </div>
        );
      })()}

      {tab === 'vehicles' && (() => {
        const residence = me.residenceCountry ?? me.country;
        const ownedCars = me.cars ?? [];
        return (
          <div className="grid c2">
            <Panel title={`Garage (${ownedCars.length})`}>
              {ownedCars.length === 0 ? (
                <p className="dim">No vehicles owned yet. Buying a car adds fuel, insurance, and service upkeep in EUR.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Vehicle</th>
                      <th className="num">Upkeep/mo</th>
                      <th className="num">Cond.</th>
                      <th className="num">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ownedCars.map((car) => (
                      <tr key={car.id}>
                        <td>
                          <strong>{car.year} {car.brand} {car.model}</strong>
                          <div className="small faint">
                            {car.isUsed ? 'Used' : 'New'} - {car.mileageKm.toLocaleString('en-IE')} km - Est. {formatMoney(car.estimatedValue)}
                          </div>
                        </td>
                        <td className="num nowrap">
                          {formatMoney(car.monthlyFuel + car.monthlyInsurance + Math.round(car.yearlyService / 12))}
                        </td>
                        <td className="num">{car.condition}%</td>
                        <td className="num nowrap">
                          <button
                            className="small"
                            disabled={car.condition >= 98}
                            onClick={() => {
                              const res = mutate((s) => {
                                const f = s.player.fighterId ? s.fighters[s.player.fighterId] : null;
                                return f ? serviceCar(s, f, car.id) : null;
                              });
                              if (res) showToast(res.message, res.ok ? 'good' : 'bad');
                            }}
                          >
                            Service
                          </button>{' '}
                          <button
                            className="small"
                            onClick={() => {
                              const res = mutate((s) => {
                                const f = s.player.fighterId ? s.fighters[s.player.fighterId] : null;
                                return f ? sellCar(s, f, car.id) : null;
                              });
                              if (res) showToast(res.message, res.ok ? 'good' : 'bad');
                            }}
                          >
                            Sell
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Panel>

            <Panel title="Vehicle showroom">
              <div className="row mb">
                <button className={`small ${carMode === 'new' ? 'primary' : ''}`} onClick={() => setCarMode('new')}>
                  New (2026)
                </button>
                <button className={`small ${carMode === 'used' ? 'primary' : ''}`} onClick={() => setCarMode('used')}>
                  Used (2021)
                </button>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Brand & model</th>
                    <th className="num">Price</th>
                    <th className="num">Fuel + Ins./mo</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {CAR_CATALOG.map((entry) => {
                    const q = carQuote(entry, carMode === 'used', residence);
                    return (
                      <tr key={entry.brand}>
                        <td>
                          <strong>{entry.brand}</strong>
                          <div className="small faint">{entry.model}</div>
                        </td>
                        <td className="num nowrap">{formatMoney(q.price)}</td>
                        <td className="num nowrap">{formatMoney(q.monthlyFuel + q.monthlyInsurance)}</td>
                        <td className="num nowrap">
                          <button
                            className="small primary"
                            onClick={() => {
                              const res = mutate((s) => {
                                const f = s.player.fighterId ? s.fighters[s.player.fighterId] : null;
                                return f ? buyCar(s, f, entry.brand, carMode === 'used') : null;
                              });
                              if (res) showToast(res.message, res.ok ? 'good' : 'bad');
                            }}
                          >
                            Buy
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Panel>
          </div>
        );
      })()}

      {tab === 'actions' && (() => {
        const residence = me.residenceCountry ?? me.country;
        const prof = economyProfileForCountry(residence);
        return (
          <Panel title="Optional career expenses">
            <p className="small dim">
              Practical investments around your career and promotion. No separate gear or nutrition categories, and no
              direct base rating bonuses. Prices reflect {residence} (EUR).
            </p>
            <table className="mt">
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="num">Cost</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {OPTIONAL_CAREER_EXPENSES.map((item) => {
                  const cost = Math.round(item.cost * prof.costIndex);
                  return (
                    <tr key={item.key}>
                      <td>
                        <strong>{item.label}</strong>
                        <div className="small faint">{item.description}</div>
                      </td>
                      <td className="num nowrap">{formatMoney(cost)}</td>
                      <td className="num nowrap">
                        <button
                          className="small primary"
                          onClick={() => {
                            const res = mutate((s) => {
                              const f = s.player.fighterId ? s.fighters[s.player.fighterId] : null;
                              return f ? purchaseCareerExpense(s, f, item.key) : null;
                            });
                            if (res) showToast(res.message, res.ok ? 'good' : 'bad');
                          }}
                        >
                          Pay
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
        );
      })()}

      {tab === 'relocation' && (() => {
        const current = me.residenceCountry ?? me.country;
        const curProf = economyProfileForCountry(current);
        return (
          <div className="grid c2">
            <Panel title="Residence & nationality">
              <KeyValues
                rows={[
                  ['Current residence', current],
                  ['Nationality (unchanged)', me.country],
                  ['Cost of living index', curProf.costIndex.toFixed(2)],
                  ['Est. effective tax rate', `${Math.round(curProf.taxRate * 100)}%`],
                  ['Reference FX rate', `1 EUR = ${curProf.fxPerEur} ${curProf.localCurrency}`],
                ]}
              />
              <p className="small faint mt">
                Relocating updates where you live, housing and vehicle pricing, and effective tax context. Your
                nationality always stays {me.country}.
              </p>
            </Panel>

            <Panel title="Move to another country">
              <table>
                <thead>
                  <tr>
                    <th>Country</th>
                    <th className="num">Cost index</th>
                    <th className="num">Tax</th>
                    <th className="num">Move cost</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {COUNTRY_ECONOMY_PROFILES.map((p) => {
                    const isHere = p.country === current;
                    const moveCost = Math.round(3200 + p.costIndex * 1800);
                    return (
                      <tr key={p.country}>
                        <td>
                          <strong>{p.country}</strong>
                          <div className="small faint">
                            {p.summary} ({p.localCurrency}: {p.fxPerEur} per EUR)
                          </div>
                        </td>
                        <td className="num">{p.costIndex.toFixed(2)}</td>
                        <td className="num">{Math.round(p.taxRate * 100)}%</td>
                        <td className="num nowrap">{formatMoney(moveCost)}</td>
                        <td className="num nowrap">
                          <button
                            className="small primary"
                            disabled={isHere}
                            onClick={() => {
                              const res = mutate((s) => {
                                const f = s.player.fighterId ? s.fighters[s.player.fighterId] : null;
                                return f ? relocateFighter(s, f, p.country) : null;
                              });
                              if (res) showToast(res.message, res.ok ? 'good' : 'bad');
                            }}
                          >
                            {isHere ? 'Current' : 'Relocate'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Panel>
          </div>
        );
      })()}

      {tab === 'ledger' && (
        <Panel title="Recent movements">
          {entries.length === 0 ? (
            <p className="dim">Nothing recorded yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Item</th>
                  <th>Note</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td className="nowrap dim small">{formatDate(e.date)}</td>
                    <td>
                      {e.direction === 'in'
                        ? INCOME_LABEL[e.kind as IncomeKind]
                        : EXPENSE_LABEL[e.kind as ExpenseKind]}
                    </td>
                    <td className="small">{e.note}</td>
                    <td className={`num ${e.direction === 'in' ? 'good' : 'bad'}`}>
                      {e.direction === 'in' ? '+' : '-'}
                      {formatMoney(e.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      )}
    </div>
  );
}
