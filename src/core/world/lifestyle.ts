import { clamp } from '../rng';
import { addDays, formatMoney, type IsoDate } from '../types/common';
import type { Fighter } from '../types/fighter';
import type { SaveGame } from '../types/save';
import { financeStateFor, record } from './finance';

/**
 * Fighter lifestyle, realistic career expenses, housing, vehicles, and international relocation.
 *
 * Every price, rent, tax estimate, upkeep, and sale value is calculated and displayed in EUR.
 * Relocating changes `fighter.residenceCountry` (never `fighter.country` / nationality) and
 * scales cost of living, housing/car pricing, tax burden, and travel context.
 *
 * No separate gear or nutrition expense categories are included, and spending money never grants
 * unrealistic direct base rating bonuses.
 */

// ---------------------------------------------------------------------------
// Countries, cost of living, taxes & exchange rates (EUR display)
// ---------------------------------------------------------------------------

export interface CountryEconomyProfile {
  country: string;
  costIndex: number; // 1.0 = Western Europe baseline
  taxRate: number; // Effective income tax rate (0.0 - 0.52)
  localCurrency: string;
  fxPerEur: number; // Reference rate; UI always converts to EUR
  summary: string;
}

export const COUNTRY_ECONOMY_PROFILES: CountryEconomyProfile[] = [
  { country: 'United States', costIndex: 1.18, taxRate: 0.34, localCurrency: 'USD', fxPerEur: 1.09, summary: 'Major fight hubs (Las Vegas, Florida, California), high camp & housing costs.' },
  { country: 'Finland', costIndex: 1.02, taxRate: 0.38, localCurrency: 'EUR', fxPerEur: 1.0, summary: 'Stable living costs, high income taxes, strong Nordic training rooms.' },
  { country: 'Sweden', costIndex: 1.08, taxRate: 0.42, localCurrency: 'SEK', fxPerEur: 11.4, summary: 'High taxes with strong wrestling and European MMA infrastructure.' },
  { country: 'Ireland', costIndex: 1.14, taxRate: 0.36, localCurrency: 'EUR', fxPerEur: 1.0, summary: 'Dublin cost of living near UK/European travel corridors.' },
  { country: 'England', costIndex: 1.18, taxRate: 0.38, localCurrency: 'GBP', fxPerEur: 0.85, summary: 'Expensive urban housing with deep UK boxing and MMA gyms.' },
  { country: 'Germany', costIndex: 1.04, taxRate: 0.4, localCurrency: 'EUR', fxPerEur: 1.0, summary: 'Balanced Central European logistics and steady overhead.' },
  { country: 'France', costIndex: 1.06, taxRate: 0.41, localCurrency: 'EUR', fxPerEur: 1.0, summary: 'Growing Paris fight scene with moderate-to-high taxes.' },
  { country: 'Netherlands', costIndex: 1.1, taxRate: 0.4, localCurrency: 'EUR', fxPerEur: 1.0, summary: 'Home of Dutch kickboxing camps with high apartment prices.' },
  { country: 'Spain', costIndex: 0.86, taxRate: 0.35, localCurrency: 'EUR', fxPerEur: 1.0, summary: 'Lower Mediterranean rent and favorable climate for year-round camps.' },
  { country: 'Poland', costIndex: 0.66, taxRate: 0.24, localCurrency: 'PLN', fxPerEur: 4.3, summary: 'Affordable European hub with strong grappling and tough sparring.' },
  { country: 'Brazil', costIndex: 0.56, taxRate: 0.27, localCurrency: 'BRL', fxPerEur: 5.5, summary: 'Low housing costs with historic BJJ and Muay Thai camps.' },
  { country: 'Thailand', costIndex: 0.44, taxRate: 0.2, localCurrency: 'THB', fxPerEur: 39.2, summary: 'Very affordable Phuket/Bangkok training lifestyle and warm climate.' },
  { country: 'United Arab Emirates', costIndex: 1.24, taxRate: 0.0, localCurrency: 'AED', fxPerEur: 4.0, summary: 'Zero personal income tax paired with high luxury rent and travel.' },
  { country: 'Canada', costIndex: 1.08, taxRate: 0.36, localCurrency: 'CAD', fxPerEur: 1.48, summary: 'Strong Montreal/Toronto gyms with moderate-high taxes.' },
  { country: 'Australia', costIndex: 1.16, taxRate: 0.37, localCurrency: 'AUD', fxPerEur: 1.65, summary: 'Long-haul travel distances offset by top-tier local gyms.' },
  { country: 'New Zealand', costIndex: 1.12, taxRate: 0.33, localCurrency: 'NZD', fxPerEur: 1.78, summary: 'Compact elite striking scene with elevated island import costs.' },
  { country: 'Japan', costIndex: 0.96, taxRate: 0.36, localCurrency: 'JPY', fxPerEur: 162, summary: 'Organized city living with classic grappling and kickboxing roots.' },
  { country: 'South Korea', costIndex: 0.88, taxRate: 0.31, localCurrency: 'KRW', fxPerEur: 1470, summary: 'Efficient Seoul living costs and high-pace MMA camps.' },
  { country: 'Mexico', costIndex: 0.58, taxRate: 0.28, localCurrency: 'MXN', fxPerEur: 19.6, summary: 'Close to US fight hubs with strong boxing and low living costs.' },
  { country: 'Russia', costIndex: 0.52, taxRate: 0.15, localCurrency: 'RUB', fxPerEur: 98, summary: 'Low overhead and dense wrestling/sambo training rooms.' },
  { country: 'Georgia', costIndex: 0.48, taxRate: 0.2, localCurrency: 'GEL', fxPerEur: 2.9, summary: 'Affordable Caucasus base with deep wrestling pedigree.' },
  { country: 'Kazakhstan', costIndex: 0.46, taxRate: 0.1, localCurrency: 'KZT', fxPerEur: 505, summary: 'Very low income tax and affordable living in Almaty/Astana.' },
];

export function economyProfileForCountry(country: string | null | undefined): CountryEconomyProfile {
  if (!country) return COUNTRY_ECONOMY_PROFILES[0];
  return (
    COUNTRY_ECONOMY_PROFILES.find((p) => p.country.toLowerCase() === country.toLowerCase()) ?? {
      country,
      costIndex: 0.82,
      taxRate: 0.28,
      localCurrency: 'EUR',
      fxPerEur: 1.0,
      summary: 'International residence base with estimated European-equivalent living costs.',
    }
  );
}

// ---------------------------------------------------------------------------
// Housing (8 tiers, rent or buy, upkeep, repairs, sell/upgrade)
// ---------------------------------------------------------------------------

export type HousingTierId =
  | 'studio'
  | 'apartment'
  | 'large-apartment'
  | 'luxury-apartment'
  | 'penthouse'
  | 'detached-house'
  | 'villa'
  | 'mansion';

export interface HousingCatalogEntry {
  id: HousingTierId;
  label: string;
  baseRentMonthly: number;
  baseBuyPrice: number;
  baseUpkeepMonthly: number;
  description: string;
}

export const HOUSING_CATALOG: HousingCatalogEntry[] = [
  { id: 'studio', label: 'Studio', baseRentMonthly: 850, baseBuyPrice: 145000, baseUpkeepMonthly: 180, description: 'Compact low-cost base close to the gym.' },
  { id: 'apartment', label: 'Apartment', baseRentMonthly: 1400, baseBuyPrice: 245000, baseUpkeepMonthly: 290, description: 'Practical one- or two-bedroom apartment.' },
  { id: 'large-apartment', label: 'Larger Apartment', baseRentMonthly: 2200, baseBuyPrice: 410000, baseUpkeepMonthly: 440, description: 'Spacious layout with room for home recovery.' },
  { id: 'luxury-apartment', label: 'Luxury Apartment', baseRentMonthly: 3900, baseBuyPrice: 760000, baseUpkeepMonthly: 760, description: 'High-floor residence in a prime district.' },
  { id: 'penthouse', label: 'Penthouse', baseRentMonthly: 7200, baseBuyPrice: 1550000, baseUpkeepMonthly: 1350, description: 'Top-floor skyline residence suited to headliners.' },
  { id: 'detached-house', label: 'Detached House', baseRentMonthly: 3400, baseBuyPrice: 680000, baseUpkeepMonthly: 690, description: 'Private yard, garage space, and quiet sleep.' },
  { id: 'villa', label: 'Villa', baseRentMonthly: 8500, baseBuyPrice: 2100000, baseUpkeepMonthly: 1850, description: 'Expansive gated property built for star athletes.' },
  { id: 'mansion', label: 'Mansion / Estate', baseRentMonthly: 19500, baseBuyPrice: 5400000, baseUpkeepMonthly: 4200, description: 'Full estate with private guest wings and grounds.' },
];

export interface FighterHousing {
  tierId: HousingTierId;
  label: string;
  tenure: 'rent' | 'own';
  country: string;
  monthlyRent: number;
  purchasePrice: number;
  estimatedValue: number;
  monthlyUpkeep: number;
  condition: number; // 0 to 100
  acquiredOn: IsoDate;
}

export function housingQuote(tierId: HousingTierId, country: string) {
  const entry = HOUSING_CATALOG.find((h) => h.id === tierId) ?? HOUSING_CATALOG[0];
  const prof = economyProfileForCountry(country);
  return {
    entry,
    monthlyRent: Math.round(entry.baseRentMonthly * prof.costIndex),
    buyPrice: Math.round(entry.baseBuyPrice * prof.costIndex),
    monthlyUpkeep: Math.round(entry.baseUpkeepMonthly * prof.costIndex),
  };
}

export function acquireHousing(
  save: SaveGame,
  fighter: Fighter,
  tierId: HousingTierId,
  tenure: 'rent' | 'own'
): { ok: boolean; message: string } {
  const country = fighter.residenceCountry ?? fighter.country;
  const quote = housingQuote(tierId, country);
  const upfront = tenure === 'own' ? quote.buyPrice : quote.monthlyRent * 2;
  const myFinance = financeStateFor(save, fighter.id);
  if (myFinance.cash < upfront) {
    return {
      ok: false,
      message: `Not enough cash (${formatMoney(upfront)} required to ${tenure === 'own' ? 'buy' : 'move in and cover deposit'}).`,
    };
  }
  // If owning a previous home, sell it back cleanly first at depreciated value.
  let soldNote = '';
  if (fighter.housing?.tenure === 'own') {
    const saleProceeds = Math.round(fighter.housing.estimatedValue * 0.94);
    record(save, fighter.id, 'in', 'asset-sale', saleProceeds, `Sold ${fighter.housing.label} in ${fighter.housing.country}`);
    soldNote = ` Previous home sold for ${formatMoney(saleProceeds)}.`;
  }
  record(
    save,
    fighter.id,
    'out',
    'housing',
    upfront,
    `${tenure === 'own' ? 'Purchased' : 'Move-in deposit for'} ${quote.entry.label} (${country})`
  );
  fighter.housing = {
    tierId,
    label: quote.entry.label,
    tenure,
    country,
    monthlyRent: tenure === 'rent' ? quote.monthlyRent : 0,
    purchasePrice: tenure === 'own' ? quote.buyPrice : 0,
    estimatedValue: tenure === 'own' ? quote.buyPrice : 0,
    monthlyUpkeep: quote.monthlyUpkeep,
    condition: 96,
    acquiredOn: save.date,
  };
  return {
    ok: true,
    message: `${fighter.name} ${tenure === 'own' ? 'bought' : 'rented'} a ${quote.entry.label} in ${country}.${soldNote}`,
  };
}

export function sellOwnedHousing(save: SaveGame, fighter: Fighter): { ok: boolean; message: string } {
  if (!fighter.housing) return { ok: false, message: 'No active housing to leave or sell.' };
  const h = fighter.housing;
  if (h.tenure === 'own') {
    const proceeds = Math.round(h.estimatedValue * (0.85 + (h.condition / 100) * 0.12));
    record(save, fighter.id, 'in', 'asset-sale', proceeds, `Sold ${h.label} (${h.country})`);
    fighter.housing = null;
    return { ok: true, message: `Sold ${h.label} for ${formatMoney(proceeds)}.` };
  }
  fighter.housing = null;
  return { ok: true, message: `Ended lease on ${h.label} in ${h.country}.` };
}

export function repairHousing(save: SaveGame, fighter: Fighter): { ok: boolean; message: string } {
  const h = fighter.housing;
  if (!h) return { ok: false, message: 'No housing on file.' };
  if (h.condition >= 98) return { ok: false, message: `${h.label} is already in top condition.` };
  const prof = economyProfileForCountry(h.country);
  const cost = Math.round((100 - h.condition) * 85 * prof.costIndex);
  const myFinance = financeStateFor(save, fighter.id);
  if (myFinance.cash < cost) {
    return { ok: false, message: `Need ${formatMoney(cost)} for maintenance and repairs.` };
  }
  record(save, fighter.id, 'out', 'housing', cost, `Housing maintenance: ${h.label}`);
  h.condition = 100;
  return { ok: true, message: `Completed maintenance on ${h.label} (${formatMoney(cost)}).` };
}

// ---------------------------------------------------------------------------
// Vehicles (all 20 requested brands, new or used, upkeep, sell/trade)
// ---------------------------------------------------------------------------

export interface CarCatalogEntry {
  brand: string;
  model: string;
  baseNewPrice: number;
  baseFuelMonthly: number;
  baseInsuranceMonthly: number;
  baseServiceYearly: number;
}

export const CAR_CATALOG: CarCatalogEntry[] = [
  { brand: 'Toyota', model: 'Corolla / Camry', baseNewPrice: 28000, baseFuelMonthly: 150, baseInsuranceMonthly: 110, baseServiceYearly: 450 },
  { brand: 'Volkswagen', model: 'Golf / Passat', baseNewPrice: 31000, baseFuelMonthly: 155, baseInsuranceMonthly: 120, baseServiceYearly: 520 },
  { brand: 'Skoda', model: 'Octavia RS', baseNewPrice: 33000, baseFuelMonthly: 150, baseInsuranceMonthly: 110, baseServiceYearly: 480 },
  { brand: 'Ford', model: 'Mustang GT', baseNewPrice: 48000, baseFuelMonthly: 260, baseInsuranceMonthly: 190, baseServiceYearly: 720 },
  { brand: 'Hyundai', model: 'Elantra N', baseNewPrice: 34000, baseFuelMonthly: 170, baseInsuranceMonthly: 130, baseServiceYearly: 490 },
  { brand: 'Kia', model: 'Stinger GT', baseNewPrice: 43000, baseFuelMonthly: 215, baseInsuranceMonthly: 165, baseServiceYearly: 580 },
  { brand: 'BMW', model: 'M3 Competition', baseNewPrice: 92000, baseFuelMonthly: 280, baseInsuranceMonthly: 310, baseServiceYearly: 1600 },
  { brand: 'Mercedes-Benz', model: 'AMG C63', baseNewPrice: 96000, baseFuelMonthly: 295, baseInsuranceMonthly: 330, baseServiceYearly: 1750 },
  { brand: 'Audi', model: 'RS6 Avant', baseNewPrice: 128000, baseFuelMonthly: 320, baseInsuranceMonthly: 370, baseServiceYearly: 1950 },
  { brand: 'Lexus', model: 'LC 500', baseNewPrice: 108000, baseFuelMonthly: 270, baseInsuranceMonthly: 280, baseServiceYearly: 1100 },
  { brand: 'Volvo', model: 'XC90 T8', baseNewPrice: 82000, baseFuelMonthly: 190, baseInsuranceMonthly: 220, baseServiceYearly: 1200 },
  { brand: 'Porsche', model: '911 Carrera', baseNewPrice: 142000, baseFuelMonthly: 290, baseInsuranceMonthly: 420, baseServiceYearly: 2400 },
  { brand: 'Nissan GT-R', model: 'GT-R Premium', baseNewPrice: 132000, baseFuelMonthly: 340, baseInsuranceMonthly: 450, baseServiceYearly: 2600 },
  { brand: 'Corvette', model: 'Stingray C8', baseNewPrice: 95000, baseFuelMonthly: 310, baseInsuranceMonthly: 360, baseServiceYearly: 1650 },
  { brand: 'Ferrari', model: '296 GTB', baseNewPrice: 315000, baseFuelMonthly: 420, baseInsuranceMonthly: 920, baseServiceYearly: 4800 },
  { brand: 'Lamborghini', model: 'Huracan Tecnica', baseNewPrice: 285000, baseFuelMonthly: 440, baseInsuranceMonthly: 980, baseServiceYearly: 5200 },
  { brand: 'Range Rover', model: 'Autobiography', baseNewPrice: 158000, baseFuelMonthly: 340, baseInsuranceMonthly: 460, baseServiceYearly: 2800 },
  { brand: 'Cadillac', model: 'Escalade ESV', baseNewPrice: 112000, baseFuelMonthly: 360, baseInsuranceMonthly: 310, baseServiceYearly: 1700 },
  { brand: 'Bentley', model: 'Continental GT', baseNewPrice: 275000, baseFuelMonthly: 390, baseInsuranceMonthly: 860, baseServiceYearly: 4500 },
  { brand: 'Rolls-Royce', model: 'Ghost Extended', baseNewPrice: 395000, baseFuelMonthly: 430, baseInsuranceMonthly: 1150, baseServiceYearly: 5900 },
];

export interface FighterCar {
  id: string;
  brand: string;
  model: string;
  year: number;
  isUsed: boolean;
  mileageKm: number;
  condition: number; // 0 to 100
  purchasePrice: number;
  estimatedValue: number;
  monthlyFuel: number;
  monthlyInsurance: number;
  yearlyService: number;
  boughtOn: IsoDate;
}

export function carQuote(entry: CarCatalogEntry, isUsed: boolean, country: string) {
  const prof = economyProfileForCountry(country);
  const price = Math.round(entry.baseNewPrice * (isUsed ? 0.56 : 1.0) * (0.9 + prof.costIndex * 0.1));
  return {
    price,
    monthlyFuel: Math.round(entry.baseFuelMonthly * prof.costIndex),
    monthlyInsurance: Math.round(entry.baseInsuranceMonthly * prof.costIndex * (isUsed ? 0.85 : 1)),
    yearlyService: Math.round(entry.baseServiceYearly * prof.costIndex * (isUsed ? 1.25 : 1)),
    year: isUsed ? 2021 : 2026,
    mileageKm: isUsed ? 64000 : 12,
    condition: isUsed ? 76 : 100,
  };
}

export function buyCar(
  save: SaveGame,
  fighter: Fighter,
  brand: string,
  isUsed: boolean
): { ok: boolean; message: string } {
  const entry = CAR_CATALOG.find((c) => c.brand === brand);
  if (!entry) return { ok: false, message: 'Vehicle not found in catalog.' };
  const country = fighter.residenceCountry ?? fighter.country;
  const quote = carQuote(entry, isUsed, country);
  const myFinance = financeStateFor(save, fighter.id);
  if (myFinance.cash < quote.price) {
    return {
      ok: false,
      message: `Need ${formatMoney(quote.price)} to buy a ${isUsed ? 'used' : 'new'} ${entry.brand} ${entry.model}.`,
    };
  }
  record(save, fighter.id, 'out', 'lifestyle', quote.price, `Bought ${isUsed ? 'used' : 'new'} ${entry.brand} ${entry.model}`);
  if (!fighter.cars) fighter.cars = [];
  fighter.cars.push({
    id: `car-${Date.now().toString(36)}-${fighter.cars.length + 1}`,
    brand: entry.brand,
    model: entry.model,
    year: quote.year,
    isUsed,
    mileageKm: quote.mileageKm,
    condition: quote.condition,
    purchasePrice: quote.price,
    estimatedValue: Math.round(quote.price * (isUsed ? 0.94 : 0.88)),
    monthlyFuel: quote.monthlyFuel,
    monthlyInsurance: quote.monthlyInsurance,
    yearlyService: quote.yearlyService,
    boughtOn: save.date,
  });
  return {
    ok: true,
    message: `${fighter.name} bought a ${quote.year} ${entry.brand} ${entry.model} for ${formatMoney(quote.price)}.`,
  };
}

export function sellCar(save: SaveGame, fighter: Fighter, carId: string): { ok: boolean; message: string } {
  if (!fighter.cars) return { ok: false, message: 'No vehicles owned.' };
  const idx = fighter.cars.findIndex((c) => c.id === carId);
  if (idx < 0) return { ok: false, message: 'Vehicle not found.' };
  const car = fighter.cars[idx];
  const proceeds = Math.round(car.estimatedValue * (0.72 + (car.condition / 100) * 0.25));
  fighter.cars.splice(idx, 1);
  record(save, fighter.id, 'in', 'asset-sale', proceeds, `Sold ${car.brand} ${car.model}`);
  return { ok: true, message: `Sold ${car.brand} ${car.model} for ${formatMoney(proceeds)}.` };
}

export function serviceCar(save: SaveGame, fighter: Fighter, carId: string): { ok: boolean; message: string } {
  const car = (fighter.cars ?? []).find((c) => c.id === carId);
  if (!car) return { ok: false, message: 'Vehicle not found.' };
  if (car.condition >= 98) return { ok: false, message: `${car.brand} ${car.model} does not need service yet.` };
  const cost = Math.round((100 - car.condition) * 28 + car.yearlyService * 0.35);
  const myFinance = financeStateFor(save, fighter.id);
  if (myFinance.cash < cost) {
    return { ok: false, message: `Need ${formatMoney(cost)} to service ${car.brand} ${car.model}.` };
  }
  record(save, fighter.id, 'out', 'lifestyle', cost, `Service & repairs: ${car.brand} ${car.model}`);
  car.condition = 100;
  return { ok: true, message: `Serviced ${car.brand} ${car.model} for ${formatMoney(cost)}.` };
}

// ---------------------------------------------------------------------------
// Expanded career expenses (NO gear or nutrition, NO direct stat bonuses)
// ---------------------------------------------------------------------------

export interface CareerExpenseItem {
  key: string;
  label: string;
  cost: number;
  category: 'coaching-fees' | 'camp-costs' | 'travel' | 'media-management' | 'lifestyle';
  description: string;
}

export const OPTIONAL_CAREER_EXPENSES: CareerExpenseItem[] = [
  { key: 'private-lesson', label: 'Private technical lesson', cost: 420, category: 'coaching-fees', description: 'Focused one-on-one session with a specialist coach.' },
  { key: 'sc-block', label: 'Strength & conditioning block', cost: 1150, category: 'coaching-fees', description: 'Structured four-week physical preparation outside base gym fees.' },
  { key: 'sparring-partners', label: 'Bring in sparring partners', cost: 2400, category: 'camp-costs', description: 'Fly in lookalike partners tailored to your next opponent.' },
  { key: 'travel-lodging', label: 'Fight-week travel & lodging upgrade', cost: 1650, category: 'travel', description: 'Quiet hotel and direct flights for you and cornermen.' },
  { key: 'pr-marketing', label: 'PR & marketing campaign', cost: 2900, category: 'media-management', description: 'Media placements and digital promotion to grow awareness.' },
  { key: 'photo-shoot', label: 'Photography & online presence', cost: 980, category: 'media-management', description: 'Professional studio shoot and highlight package for social channels.' },
  { key: 'sponsor-pitch', label: 'Sponsor acquisition push', cost: 1200, category: 'media-management', description: 'Deck preparation and outreach fees to attract commercial partners.' },
];

export function purchaseCareerExpense(save: SaveGame, fighter: Fighter, key: string): { ok: boolean; message: string } {
  const item = OPTIONAL_CAREER_EXPENSES.find((e) => e.key === key);
  if (!item) return { ok: false, message: 'Unknown expense item.' };
  const prof = economyProfileForCountry(fighter.residenceCountry ?? fighter.country);
  const cost = Math.round(item.cost * prof.costIndex);
  const myFinance = financeStateFor(save, fighter.id);
  if (myFinance.cash < cost) {
    return { ok: false, message: `Need ${formatMoney(cost)} for ${item.label}.` };
  }
  record(save, fighter.id, 'out', item.category, cost, `${item.label} (${prof.country})`);
  const boosts = (fighter.careerBoosts ??= {});
  let effectNote = '';
  switch (item.key) {
    case 'private-lesson': {
      boosts.privateLessonsLeft = Math.min(8, (boosts.privateLessonsLeft ?? 0) + 2);
      if (fighter.subAttributes) {
        // Modest immediate technical refinement without unrealistic base rating jumps.
        const sa = fighter.subAttributes;
        sa.accuracy = clamp(sa.accuracy + 0.35, 10, 99);
        sa.timing = clamp(sa.timing + 0.35, 10, 99);
        sa.fightIq = clamp(sa.fightIq + 0.25, 10, 99);
      }
      effectNote = ' Next 2 camp weeks gain specialist coaching bonus plus sharper timing & accuracy drills.';
      break;
    }
    case 'sc-block': {
      boosts.scBlockUntil = addDays(save.date, 28);
      fighter.campSharpness = clamp((fighter.campSharpness ?? 0.5) + 0.04, 0, 1);
      effectNote = ' Active for 28 days: stronger conditioning, cardio development, and fight-night stamina.';
      break;
    }
    case 'sparring-partners': {
      boosts.sparringPrepUntil = addDays(save.date, 35);
      effectNote = ' Active for 35 days: higher sparring quality and better tactical familiarity for your next bout.';
      break;
    }
    case 'travel-lodging': {
      boosts.travelUpgradeUntil = addDays(save.date, 42);
      fighter.morale = clamp(fighter.morale + 3, 0, 100);
      fighter.happiness = clamp(fighter.happiness + 2, 0, 100);
      effectNote = ' Active for 42 days: smoother travel recovery, lower weight-cut stress, and fresher fight-night readiness.';
      break;
    }
    case 'pr-marketing': {
      if (fighter.fame) {
        fighter.fame.recognition = clamp(fighter.fame.recognition + 4.5, 0, 100);
        fighter.fame.favorability = clamp(fighter.fame.favorability + 1.5, 1, 100);
        fighter.fame.sponsorAppeal = clamp(fighter.fame.sponsorAppeal + 2.5, 0, 100);
      }
      if (fighter.social?.followers) {
        fighter.social.followers.photo += Math.max(250, Math.round(fighter.social.followers.photo * 0.06));
        fighter.social.followers.longform += Math.max(120, Math.round(fighter.social.followers.longform * 0.05));
      }
      fighter.popularity = clamp(fighter.popularity + 2.5, 0, 100);
      effectNote = ' Recognition, fan growth, and sponsor appeal increased.';
      break;
    }
    case 'photo-shoot': {
      if (fighter.fame) {
        fighter.fame.recognition = clamp(fighter.fame.recognition + 2.2, 0, 100);
        fighter.fame.sponsorAppeal = clamp(fighter.fame.sponsorAppeal + 3.5, 0, 100);
        fighter.fame.favorability = clamp(fighter.fame.favorability + 1.2, 1, 100);
      }
      if (fighter.social?.followers) {
        fighter.social.followers.photo += Math.max(180, Math.round(fighter.social.followers.photo * 0.05));
        fighter.social.followers.video += Math.max(160, Math.round(fighter.social.followers.video * 0.06));
      }
      effectNote = ' Sponsor appeal and social media reach improved.';
      break;
    }
    case 'sponsor-pitch': {
      boosts.sponsorPitchUntil = addDays(save.date, 42);
      if (fighter.fame) {
        fighter.fame.sponsorAppeal = clamp(fighter.fame.sponsorAppeal + 3, 0, 100);
      }
      effectNote = ' Active for 42 days: substantially higher odds of attracting commercial sponsor offers.';
      break;
    }
  }
  return { ok: true, message: `Paid ${formatMoney(cost)} for ${item.label}.${effectNote}` };
}

// ---------------------------------------------------------------------------
// International relocation (nationality NEVER changes)
// ---------------------------------------------------------------------------

export function relocateFighter(
  save: SaveGame,
  fighter: Fighter,
  targetCountry: string
): { ok: boolean; message: string } {
  const current = fighter.residenceCountry ?? fighter.country;
  if (current === targetCountry) {
    return { ok: false, message: `${fighter.name} already resides in ${targetCountry}.` };
  }
  const prof = economyProfileForCountry(targetCountry);
  const relocationCost = Math.round(3200 + prof.costIndex * 1800);
  const myFinance = financeStateFor(save, fighter.id);
  if (myFinance.cash < relocationCost) {
    return {
      ok: false,
      message: `Need ${formatMoney(relocationCost)} to relocate to ${targetCountry} (flights, visas, moving costs).`,
    };
  }
  record(save, fighter.id, 'out', 'travel', relocationCost, `Relocation from ${current} to ${targetCountry}`);
  fighter.residenceCountry = targetCountry;
  // Nationality (`fighter.country`) intentionally remains unchanged.
  return {
    ok: true,
    message: `${fighter.name} relocated to ${targetCountry} (${formatMoney(relocationCost)} moving cost). Nationality remains ${fighter.country}.`,
  };
}

/** Monthly upkeep rollup for housing and vehicles (charged via existing finance ledger). */
export function monthlyLifestyleCost(fighter: Fighter): number {
  let total = 0;
  if (fighter.housing) {
    total += fighter.housing.monthlyRent + fighter.housing.monthlyUpkeep;
  }
  for (const car of fighter.cars ?? []) {
    total += car.monthlyFuel + car.monthlyInsurance + Math.round(car.yearlyService / 12);
  }
  return Math.round(total);
}
