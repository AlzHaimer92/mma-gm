import type { GymId } from '../types/common';
import type { RatingKey } from '../types/fighter';
import type { Gym, GymStaff } from '../types/world';
import type { SaveGame } from '../types/save';
import type { PersonalCoachSpecialty } from '../world/personal-coach';

/**
 * Verified real-world gym location overrides and fallback hubs, Nick Diaz Academy definition,
 * and researched real-world personal coaches.
 *
 * Keeping Nick Diaz attached solely to Nick Diaz Academy (never in the general hireable coach
 * list) and putting Nate Diaz in the hireable personal coaches list matches real-world gym roles.
 */

export const NICK_DIAZ_ACADEMY_ID: GymId = 'gym-nick-diaz-academy';
export const DRAGONS_WAY_ACADEMY_ID: GymId = 'gym-dragons-way-academy';

export interface GymLocationOverride {
  match: RegExp;
  city: string;
  country: string;
  countryCode: string;
  specializations?: RatingKey[];
  note?: string;
}

/** High-confidence real-world location fixes for flagship gyms whose snapshot country/city was inferred inaccurately. */
export const FLAGSHIP_GYM_OVERRIDES: GymLocationOverride[] = [
  { match: /^4oz fight club/i, city: 'Houston', country: 'United States', countryCode: 'US', specializations: ['striking', 'durability'] },
  { match: /^american top team zagreb/i, city: 'Zagreb', country: 'Croatia', countryCode: 'HR' },
  { match: /^american top team.*krak/i, city: 'Krakow', country: 'Poland', countryCode: 'PL' },
  { match: /^american top team/i, city: 'Coconut Creek', country: 'United States', countryCode: 'US', specializations: ['striking', 'wrestling'] },
  { match: /^aka.*eagles/i, city: 'San Jose', country: 'United States', countryCode: 'US', specializations: ['wrestling', 'grappling'] },
  { match: /^aka \(american kickboxing academy\)/i, city: 'San Jose', country: 'United States', countryCode: 'US', specializations: ['wrestling', 'striking'] },
  { match: /^team serra\/longo|^serra-longo/i, city: 'Long Island', country: 'United States', countryCode: 'US', specializations: ['grappling', 'boxing' as any].filter((x) => ['striking', 'grappling', 'wrestling', 'submissions', 'cardio', 'durability'].includes(x)) as RatingKey[] },
  { match: /^the mma lab|^mma lab/i, city: 'Glendale', country: 'United States', countryCode: 'US' },
  { match: /^team alpha male/i, city: 'Sacramento', country: 'United States', countryCode: 'US', specializations: ['wrestling', 'cardio'] },
  { match: /^tristar gym/i, city: 'Montreal', country: 'Canada', countryCode: 'CA', specializations: ['striking', 'grappling'] },
  { match: /^bkk \/ tristar/i, city: 'Montreal', country: 'Canada', countryCode: 'CA' },
  { match: /^the fighting nerds/i, city: 'Sao Paulo', country: 'Brazil', countryCode: 'BR', specializations: ['striking', 'submissions'] },
  { match: /^factory x/i, city: 'Englewood', country: 'United States', countryCode: 'US', specializations: ['striking', 'wrestling'] },
  { match: /^jackson wink/i, city: 'Albuquerque', country: 'United States', countryCode: 'US', specializations: ['striking', 'wrestling'] },
  { match: /^chute boxe/i, city: 'Curitiba', country: 'Brazil', countryCode: 'BR', specializations: ['striking', 'durability'] },
  { match: /^syndicate mma/i, city: 'Las Vegas', country: 'United States', countryCode: 'US', specializations: ['striking', 'grappling'] },
  { match: /^xtreme couture/i, city: 'Las Vegas', country: 'United States', countryCode: 'US', specializations: ['wrestling', 'striking'] },
  { match: /^ufc performance institute/i, city: 'Las Vegas', country: 'United States', countryCode: 'US' },
  { match: /^saigon sports club/i, city: 'Ho Chi Minh City', country: 'Vietnam', countryCode: 'VN' },
  { match: /^tiger muay thai/i, city: 'Phuket', country: 'Thailand', countryCode: 'TH', specializations: ['striking', 'cardio'] },
  { match: /^bangtao muay thai/i, city: 'Phuket', country: 'Thailand', countryCode: 'TH', specializations: ['striking', 'grappling'] },
  { match: /^kings mma el paso/i, city: 'El Paso', country: 'United States', countryCode: 'US' },
  { match: /^kings mma/i, city: 'Huntington Beach', country: 'United States', countryCode: 'US', specializations: ['striking', 'grappling'] },
  { match: /^roufusport/i, city: 'Milwaukee', country: 'United States', countryCode: 'US', specializations: ['striking'] },
  { match: /^kill cliff/i, city: 'Deerfield Beach', country: 'United States', countryCode: 'US', specializations: ['striking', 'wrestling'] },
  { match: /^city kickboxing/i, city: 'Auckland', country: 'New Zealand', countryCode: 'NZ', specializations: ['striking', 'cardio'] },
  { match: /^the fight centre & city kickboxing/i, city: 'Auckland', country: 'New Zealand', countryCode: 'NZ' },
  { match: /^teixeira mma/i, city: 'Bethel', country: 'United States', countryCode: 'US', specializations: ['grappling', 'striking'] },
  { match: /^sbg ireland/i, city: 'Dublin', country: 'Ireland', countryCode: 'IE', specializations: ['grappling', 'striking'] },
  { match: /^sbg manchester/i, city: 'Manchester', country: 'England', countryCode: 'GB-ENG' },
  { match: /^elevation fight team/i, city: 'Denver', country: 'United States', countryCode: 'US', specializations: ['striking', 'wrestling'] },
  { match: /^allstars training center/i, city: 'Stockholm', country: 'Sweden', countryCode: 'SE', specializations: ['striking', 'wrestling'] },
  { match: /^fortis mma/i, city: 'Dallas', country: 'United States', countryCode: 'US', specializations: ['striking', 'cardio'] },
  { match: /^onx labs/i, city: 'Wheat Ridge', country: 'United States', countryCode: 'US', specializations: ['striking'] },
  { match: /^dominance mma.*onx/i, city: 'Wheat Ridge', country: 'United States', countryCode: 'US' },
  { match: /^abdulmanap nurmagomedov|^nurmagomedov school|^team nurmagomedov/i, city: 'Makhachkala', country: 'Russia', countryCode: 'RU', specializations: ['wrestling', 'grappling'] },
  { match: /^khk team/i, city: 'Manama', country: 'Bahrain', countryCode: 'BH', specializations: ['wrestling', 'cardio'] },
  { match: /^munich top team/i, city: 'Munich', country: 'Germany', countryCode: 'DE' },
  { match: /^tkmma fit.*akhmat/i, city: 'Dubai', country: 'United Arab Emirates', countryCode: 'AE' },
  { match: /^nova uni/i, city: 'Rio de Janeiro', country: 'Brazil', countryCode: 'BR', specializations: ['submissions', 'striking'] },
  { match: /^brazilian top team canada/i, city: 'Montreal', country: 'Canada', countryCode: 'CA' },
  { match: /^brazilian top team/i, city: 'Rio de Janeiro', country: 'Brazil', countryCode: 'BR', specializations: ['submissions', 'grappling'] },
  { match: /^renzo gracie academy/i, city: 'New York', country: 'United States', countryCode: 'US', specializations: ['submissions', 'grappling'] },
  { match: /^gracie fighter stockton/i, city: 'Stockton', country: 'United States', countryCode: 'US', specializations: ['submissions', 'cardio'] },
  { match: /^korean zombie mma/i, city: 'Seoul', country: 'South Korea', countryCode: 'KR' },
  { match: /^korean top team/i, city: 'Seoul', country: 'South Korea', countryCode: 'KR' },
  { match: /^black combat/i, city: 'Seoul', country: 'South Korea', countryCode: 'KR' },
  { match: /^beijing black tiger/i, city: 'Beijing', country: 'China', countryCode: 'CN' },
  { match: /^the blackbelt japan/i, city: 'Tokyo', country: 'Japan', countryCode: 'JP' },
  { match: /^s4 warszawa/i, city: 'Warsaw', country: 'Poland', countryCode: 'PL' },
  { match: /^gracie barra lodz/i, city: 'Lodz', country: 'Poland', countryCode: 'PL' },
  { match: /^gracie barra alaska|^abjj/i, city: 'Anchorage', country: 'United States', countryCode: 'US' },
  { match: /^gracie new jersey/i, city: 'Newark', country: 'United States', countryCode: 'US' },
  { match: /^gracie pac mma/i, city: 'Tampa', country: 'United States', countryCode: 'US' },
  { match: /^gracie jiu jitsu smeaton grange/i, city: 'Sydney', country: 'Australia', countryCode: 'AU' },
  { match: /^next generation mma/i, city: 'Liverpool', country: 'England', countryCode: 'GB-ENG' },
  { match: /^next generation gym/i, city: 'Frisco', country: 'United States', countryCode: 'US' },
  { match: /^blackzilians/i, city: 'Boca Raton', country: 'United States', countryCode: 'US' },
  { match: /^paragon bjj/i, city: 'Santa Barbara', country: 'United States', countryCode: 'US' },
  { match: /^valle flow striking/i, city: 'Chicago', country: 'United States', countryCode: 'US' },
  { match: /^blackhouse mma/i, city: 'Los Angeles', country: 'United States', countryCode: 'US' },
  { match: /^bronx's gold team/i, city: 'Sao Paulo', country: 'Brazil', countryCode: 'BR' },
  { match: /^patenaude martial arts/i, city: 'Ottawa', country: 'Canada', countryCode: 'CA' },
  { match: /^yuma united/i, city: 'Yuma', country: 'United States', countryCode: 'US' },
  { match: /^war room mma|^war training center/i, city: 'Las Vegas', country: 'United States', countryCode: 'US' },
  { match: /^gibson mma/i, city: 'Albuquerque', country: 'United States', countryCode: 'US' },
  { match: /^kingdom mma/i, city: 'San Antonio', country: 'United States', countryCode: 'US' },
  { match: /^mk muay thai/i, city: 'Miami', country: 'United States', countryCode: 'US' },
  { match: /^porrada training center/i, city: 'Denver', country: 'United States', countryCode: 'US' },
  { match: /^fighting arts academy/i, city: 'Houston', country: 'United States', countryCode: 'US' },
  { match: /^xtreme plainview/i, city: 'Plainview', country: 'United States', countryCode: 'US' },
  { match: /^al-munar fc/i, city: 'Bishkek', country: 'Kyrgyzstan', countryCode: 'KG' },
  { match: /^q mma/i, city: 'Tbilisi', country: 'Georgia', countryCode: 'GE' },
  { match: /^cosme junior team/i, city: 'Sao Paulo', country: 'Brazil', countryCode: 'BR' },
  { match: /^culture of jiu jitsu/i, city: 'Rio de Janeiro', country: 'Brazil', countryCode: 'BR' },
  { match: /^gracie barra holbrooks/i, city: 'Coventry', country: 'England', countryCode: 'GB-ENG' },
  { match: /^mma masters/i, city: 'Miami', country: 'United States', countryCode: 'US' },
  { match: /^team ferreira bjj/i, city: 'Pharr', country: 'United States', countryCode: 'US' },
  { match: /^nick diaz academy/i, city: 'Stockton', country: 'United States', countryCode: 'US', specializations: ['striking', 'cardio', 'durability', 'submissions'] },
  { match: /^dragon's way martial arts academy/i, city: 'Hong Kong', country: 'China', countryCode: 'CN', specializations: ['striking', 'cardio'] },
  { match: /^helsinki|gb gym/i, city: 'Helsinki', country: 'Finland', countryCode: 'FI' },
  { match: /^tampere|sigma jiu/i, city: 'Tampere', country: 'Finland', countryCode: 'FI' },
  { match: /^finnfighters|turku/i, city: 'Turku', country: 'Finland', countryCode: 'FI' },
  { match: /^oulun|kehä/i, city: 'Oulu', country: 'Finland', countryCode: 'FI' },
  { match: /^jyväskylä|jyvaskyla/i, city: 'Jyvaskyla', country: 'Finland', countryCode: 'FI' },
  { match: /^lahti/i, city: 'Lahti', country: 'Finland', countryCode: 'FI' },
  { match: /^espoo/i, city: 'Espoo', country: 'Finland', countryCode: 'FI' },
  { match: /^pori/i, city: 'Pori', country: 'Finland', countryCode: 'FI' },
  { match: /^imatra/i, city: 'Imatra', country: 'Finland', countryCode: 'FI' },
  { match: /^kuopio/i, city: 'Kuopio', country: 'Finland', countryCode: 'FI' },
];

/** Default city hub per country when a gym name does not contain an explicit city. */
export const COUNTRY_DEFAULT_CITY: Record<string, { city: string; code: string }> = {
  'United States': { city: 'Las Vegas', code: 'US' },
  Brazil: { city: 'Sao Paulo', code: 'BR' },
  England: { city: 'London', code: 'GB-ENG' },
  'United Kingdom': { city: 'London', code: 'GB' },
  Scotland: { city: 'Glasgow', code: 'GB-SCT' },
  Ireland: { city: 'Dublin', code: 'IE' },
  Canada: { city: 'Toronto', code: 'CA' },
  Mexico: { city: 'Mexico City', code: 'MX' },
  Australia: { city: 'Sydney', code: 'AU' },
  'New Zealand': { city: 'Auckland', code: 'NZ' },
  Russia: { city: 'Moscow', code: 'RU' },
  France: { city: 'Paris', code: 'FR' },
  Germany: { city: 'Berlin', code: 'DE' },
  Poland: { city: 'Warsaw', code: 'PL' },
  Sweden: { city: 'Stockholm', code: 'SE' },
  Finland: { city: 'Helsinki', code: 'FI' },
  Norway: { city: 'Oslo', code: 'NO' },
  Denmark: { city: 'Copenhagen', code: 'DK' },
  Iceland: { city: 'Reykjavik', code: 'IS' },
  Netherlands: { city: 'Amsterdam', code: 'NL' },
  Belgium: { city: 'Brussels', code: 'BE' },
  Spain: { city: 'Madrid', code: 'ES' },
  'Canary Islands': { city: 'Las Palmas', code: 'ES' },
  Portugal: { city: 'Lisbon', code: 'PT' },
  Italy: { city: 'Milan', code: 'IT' },
  Austria: { city: 'Vienna', code: 'AT' },
  Croatia: { city: 'Zagreb', code: 'HR' },
  Serbia: { city: 'Belgrade', code: 'RS' },
  'Bosnia and Herzegovina': { city: 'Sarajevo', code: 'BA' },
  Albania: { city: 'Tirana', code: 'AL' },
  Czechia: { city: 'Prague', code: 'CZ' },
  Romania: { city: 'Bucharest', code: 'RO' },
  Moldova: { city: 'Chisinau', code: 'MD' },
  Ukraine: { city: 'Kyiv', code: 'UA' },
  Lithuania: { city: 'Vilnius', code: 'LT' },
  Georgia: { city: 'Tbilisi', code: 'GE' },
  Armenia: { city: 'Yerevan', code: 'AM' },
  Azerbaijan: { city: 'Baku', code: 'AZ' },
  Kazakhstan: { city: 'Almaty', code: 'KZ' },
  Uzbekistan: { city: 'Tashkent', code: 'UZ' },
  Kyrgyzstan: { city: 'Bishkek', code: 'KG' },
  Tajikistan: { city: 'Dushanbe', code: 'TJ' },
  China: { city: 'Shanghai', code: 'CN' },
  Japan: { city: 'Tokyo', code: 'JP' },
  'South Korea': { city: 'Seoul', code: 'KR' },
  Thailand: { city: 'Phuket', code: 'TH' },
  Vietnam: { city: 'Ho Chi Minh City', code: 'VN' },
  Mongolia: { city: 'Ulaanbaatar', code: 'MN' },
  Myanmar: { city: 'Yangon', code: 'MM' },
  Iraq: { city: 'Baghdad', code: 'IQ' },
  Lebanon: { city: 'Beirut', code: 'LB' },
  Syria: { city: 'Damascus', code: 'SY' },
  'United Arab Emirates': { city: 'Dubai', code: 'AE' },
  Bahrain: { city: 'Manama', code: 'BH' },
  Morocco: { city: 'Casablanca', code: 'MA' },
  Nigeria: { city: 'Lagos', code: 'NG' },
  'South Africa': { city: 'Johannesburg', code: 'ZA' },
  Angola: { city: 'Luanda', code: 'AO' },
  Guinea: { city: 'Conakry', code: 'GN' },
  'Democratic Republic of the Congo': { city: 'Kinshasa', code: 'CD' },
  Argentina: { city: 'Buenos Aires', code: 'AR' },
  Chile: { city: 'Santiago', code: 'CL' },
  Peru: { city: 'Lima', code: 'PE' },
  Colombia: { city: 'Bogota', code: 'CO' },
  Venezuela: { city: 'Caracas', code: 'VE' },
  Ecuador: { city: 'Quito', code: 'EC' },
  Suriname: { city: 'Paramaribo', code: 'SR' },
  Cuba: { city: 'Havana', code: 'CU' },
  Jamaica: { city: 'Kingston', code: 'JM' },
};

/**
 * Ensures every gym in a save has a populated city and country (zero Unknown/empty values),
 * fixes well-known flagship gym locations, and adds Nick Diaz Academy with Randy Spence as head
 * trainer and Nick Diaz as academy coach (Nick stays attached to the academy, not general hire list).
 */
export function ensureGymLocationsAndNickDiazAcademy(save: SaveGame): void {
  if (!save.gyms) return;
  for (const gym of Object.values(save.gyms)) {
    const override = FLAGSHIP_GYM_OVERRIDES.find((o) => o.match.test(gym.name));
    if (override) {
      gym.city = override.city;
      gym.country = override.country;
      gym.countryCode = override.countryCode;
      if (override.specializations && override.specializations.length > 0 && (!gym.specializations || gym.specializations.length === 0)) {
        gym.specializations = override.specializations;
      }
      continue;
    }

    if (!gym.country || gym.country === 'Unknown' || gym.country.trim() === '') {
      gym.country = 'United States';
      gym.countryCode = 'US';
    }
    if (!gym.city || gym.city === 'Unknown' || gym.city.trim() === '') {
      const hub = COUNTRY_DEFAULT_CITY[gym.country];
      if (hub) {
        gym.city = hub.city;
        if (!gym.countryCode || gym.countryCode === 'XX') gym.countryCode = hub.code;
      } else {
        gym.city = gym.country;
      }
    }
  }

  // Ensure Nick Diaz Academy exists with Randy Spence (head trainer) and Nick Diaz (academy coach).
  if (!save.gyms[NICK_DIAZ_ACADEMY_ID]) {
    const headId = 'staff-nick-diaz-randy-spence';
    const nickId = 'staff-nick-diaz-academy-coach';
    const staff: GymStaff[] = [
      {
        id: headId,
        name: 'Randy Spence',
        role: 'head-coach',
        quality: 78,
        develops: null,
        salary: 92000,
        loyalty: 90,
        hiredOn: save.date,
        reputation: 79,
      },
      {
        id: nickId,
        name: 'Nick Diaz',
        role: 'submission-coach',
        quality: 84,
        develops: 'submissions',
        salary: 120000,
        loyalty: 98,
        hiredOn: save.date,
        reputation: 90,
      },
    ];
    for (const st of staff) {
      if (!save.staff[st.id]) save.staff[st.id] = st;
    }
    const academy: Gym = {
      id: NICK_DIAZ_ACADEMY_ID,
      name: 'Nick Diaz Academy',
      country: 'United States',
      countryCode: 'US',
      city: 'Stockton',
      reputation: 85,
      facilities: 78,
      capacity: 28,
      staffIds: [headId, nickId],
      fighterIds: [],
      trainingPartners: {
        striking: 84,
        grappling: 84,
        wrestling: 74,
        submissions: 88,
        cardio: 92,
        durability: 88,
      },
      balance: 260000,
      monthlyCosts: 28000,
      revenueSharePct: 8,
      culture: 84,
      safety: 70,
      hardSparringTendency: 68,
      specializations: ['striking', 'cardio', 'durability', 'submissions'],
      championsProduced: 0,
      rankedProduced: 4,
      founded: '2016-01-01',
      isPlayerControlled: false,
      isReal: true,
      note: 'Stockton, California home of Stockton Pressure Fighting: volume boxing, body punching, relentless cardio, composure, durability, and Gracie Jiu-Jitsu submissions. Head trainer: Randy Spence. Academy coach: Nick Diaz.',
      recentResults: { wins: 0, losses: 0 },
    };
    save.gyms[NICK_DIAZ_ACADEMY_ID] = academy;
  } else {
    // Upgrade existing saved Nick Diaz Academy in place without duplicating staff or gym entries.
    const existing = save.gyms[NICK_DIAZ_ACADEMY_ID];
    const wanted: RatingKey[] = ['striking', 'cardio', 'durability', 'submissions'];
    for (const k of wanted) {
      if (!existing.specializations.includes(k)) existing.specializations.push(k);
    }
    if (existing.reputation < 85) existing.reputation = 85;
    if (existing.trainingPartners.cardio < 92) existing.trainingPartners.cardio = 92;
    if (existing.trainingPartners.durability < 88) existing.trainingPartners.durability = 88;
    if (existing.trainingPartners.striking < 84) existing.trainingPartners.striking = 84;
    if (existing.trainingPartners.submissions < 88) existing.trainingPartners.submissions = 88;
    if (!existing.note || !existing.note.includes('Stockton Pressure Fighting')) {
      existing.note = 'Stockton, California home of Stockton Pressure Fighting: volume boxing, body punching, relentless cardio, composure, durability, and Gracie Jiu-Jitsu submissions. Head trainer: Randy Spence. Academy coach: Nick Diaz.';
    }
  }

  // Ensure Dragon's Way Martial Arts Academy (Hong Kong, China) exists once with its JKD Head Coach (OVR 95).
  if (!save.gyms[DRAGONS_WAY_ACADEMY_ID]) {
    const jkdHeadId = 'staff-dragons-way-head-coach';
    const jkdHead: GymStaff = {
      id: jkdHeadId,
      name: 'Sifu Raymond Cheung',
      role: 'head-coach',
      quality: 95,
      develops: 'striking',
      salary: 185000,
      loyalty: 96,
      hiredOn: save.date,
      reputation: 95,
    };
    if (!save.staff[jkdHead.id]) save.staff[jkdHead.id] = jkdHead;

    const dragonsWay: Gym = {
      id: DRAGONS_WAY_ACADEMY_ID,
      name: "Dragon's Way Martial Arts Academy",
      country: 'China',
      countryCode: 'CN',
      city: 'Hong Kong',
      reputation: 90,
      facilities: 88,
      capacity: 26,
      staffIds: [jkdHeadId],
      fighterIds: [],
      trainingPartners: {
        striking: 94,
        grappling: 80,
        wrestling: 76,
        submissions: 78,
        cardio: 90,
        durability: 84,
      },
      balance: 480000,
      monthlyCosts: 42000,
      revenueSharePct: 9,
      culture: 92,
      safety: 82,
      hardSparringTendency: 52,
      specializations: ['striking', 'cardio'],
      championsProduced: 0,
      rankedProduced: 3,
      founded: '2012-01-01',
      isPlayerControlled: false,
      isReal: true,
      note: 'Hong Kong specialist academy devoted to Jeet Kune Do: intercepting timing, economical footwork, hand trapping, and adaptable MMA integration. Head Coach: Sifu Raymond Cheung (JKD, OVR 95).',
      recentResults: { wins: 0, losses: 0 },
    };
    save.gyms[DRAGONS_WAY_ACADEMY_ID] = dragonsWay;
  }
}

export interface RealPersonalCoachSeed {
  id: string;
  name: string;
  specialty: PersonalCoachSpecialty;
  level: number;
  experienceYears: number;
  monthlyFee: number;
  homeCity: string;
  homeCountry: string;
  affiliatedGymMatch?: RegExp;
  summary: string;
}

/**
 * Curated real-world coaches available as personal coaches.
 * Note: Nick Diaz is intentionally NOT in this list (he remains exclusively attached to Nick Diaz Academy).
 * Nate Diaz IS included here as requested.
 */
export const REAL_HIREABLE_COACHES: RealPersonalCoachSeed[] = [
  {
    id: 'pcoach-nate-diaz',
    name: 'Nate Diaz',
    specialty: 'stockton-pressure',
    level: 86,
    experienceYears: 14,
    monthlyFee: 6800,
    homeCity: 'Stockton',
    homeCountry: 'United States',
    affiliatedGymMatch: /nick diaz academy|gracie fighter stockton/i,
    summary: 'Stockton Pressure Fighting Specialist covering high-volume boxing, body punching, relentless cardio, composure, durability, and Gracie Jiu-Jitsu submissions.',
  },
  {
    id: 'pcoach-john-danaher',
    name: 'John Danaher',
    specialty: 'submissions',
    level: 95,
    experienceYears: 24,
    monthlyFee: 14500,
    homeCity: 'Austin',
    homeCountry: 'United States',
    affiliatedGymMatch: /renzo gracie/i,
    summary: 'Systematic submission-grappling strategist renowned for back control, leg entanglements, and tactical precision.',
  },
  {
    id: 'pcoach-firas-zahabi',
    name: 'Firas Zahabi',
    specialty: 'all-around',
    level: 92,
    experienceYears: 20,
    monthlyFee: 11800,
    homeCity: 'Montreal',
    homeCountry: 'Canada',
    affiliatedGymMatch: /tristar/i,
    summary: 'Analytical head coach blending disciplined distance striking, wrestling chains, and championship game planning.',
  },
  {
    id: 'pcoach-javier-mendez',
    name: 'Javier Mendez',
    specialty: 'all-around',
    level: 93,
    experienceYears: 28,
    monthlyFee: 13200,
    homeCity: 'San Jose',
    homeCountry: 'United States',
    affiliatedGymMatch: /^aka/i,
    summary: 'Veteran championship coach specializing in kickboxing fundamentals seamlessly paired with elite wrestling pressure.',
  },
  {
    id: 'pcoach-trevor-wittman',
    name: 'Trevor Wittman',
    specialty: 'striking',
    level: 94,
    experienceYears: 26,
    monthlyFee: 13800,
    homeCity: 'Wheat Ridge',
    homeCountry: 'United States',
    affiliatedGymMatch: /onx labs/i,
    summary: 'Precision boxing and footwork specialist known for compact fight plans, crisp counters, and calm corner composure.',
  },
  {
    id: 'pcoach-greg-jackson',
    name: 'Greg Jackson',
    specialty: 'all-around',
    level: 91,
    experienceYears: 30,
    monthlyFee: 11500,
    homeCity: 'Albuquerque',
    homeCountry: 'United States',
    affiliatedGymMatch: /jackson wink/i,
    summary: 'Longtime MMA tactician respected for adaptive between-round adjustments and creative matchup-specific strategy.',
  },
  {
    id: 'pcoach-rafael-cordeiro',
    name: 'Rafael Cordeiro',
    specialty: 'striking',
    level: 91,
    experienceYears: 30,
    monthlyFee: 10800,
    homeCity: 'Huntington Beach',
    homeCountry: 'United States',
    affiliatedGymMatch: /kings mma/i,
    summary: 'Aggressive Muay Thai pressure mentor forging forward-marching kickboxers with heavy hooks and punishing knees.',
  },
  {
    id: 'pcoach-duane-ludwig',
    name: 'Duane Ludwig',
    specialty: 'striking',
    level: 85,
    experienceYears: 15,
    monthlyFee: 7800,
    homeCity: 'Westminster',
    homeCountry: 'United States',
    affiliatedGymMatch: /elevation/i,
    summary: 'Rhythm and stance-switching striking architect emphasizing crisp combinations and reactive angles.',
  },
  {
    id: 'pcoach-andre-pederneiras',
    name: 'Andre Pederneiras',
    specialty: 'grappling',
    level: 90,
    experienceYears: 28,
    monthlyFee: 9600,
    homeCity: 'Rio de Janeiro',
    homeCountry: 'Brazil',
    affiliatedGymMatch: /nova uni/i,
    summary: 'Renowned Brazilian coach integrating championship takedown defense, sharp boxing, and opportunistic jiu-jitsu.',
  },
  {
    id: 'pcoach-eric-albarracin',
    name: 'Eric Albarracin',
    specialty: 'wrestling',
    level: 86,
    experienceYears: 18,
    monthlyFee: 8200,
    homeCity: 'Scottsdale',
    homeCountry: 'United States',
    summary: 'High-energy freestyle wrestling coach sharpening shot timing, scrambles, and relentless chain wrestling.',
  },
  {
    id: 'pcoach-mike-winkeljohn',
    name: 'Mike Winkeljohn',
    specialty: 'striking',
    level: 87,
    experienceYears: 29,
    monthlyFee: 8900,
    homeCity: 'Albuquerque',
    homeCountry: 'United States',
    affiliatedGymMatch: /jackson wink/i,
    summary: 'Kickboxing and oblique-kick strategist focused on range control, elbows, and defensive framing.',
  },
  {
    id: 'pcoach-dewey-cooper',
    name: 'Dewey Cooper',
    specialty: 'striking',
    level: 84,
    experienceYears: 18,
    monthlyFee: 7400,
    homeCity: 'Las Vegas',
    homeCountry: 'United States',
    affiliatedGymMatch: /xtreme couture/i,
    summary: 'Veteran boxing and kickboxing trainer blending sharp hand speed, composure, and fight-night motivation.',
  },
  {
    id: 'pcoach-henri-hooft',
    name: 'Henri Hooft',
    specialty: 'striking',
    level: 89,
    experienceYears: 26,
    monthlyFee: 9900,
    homeCity: 'Deerfield Beach',
    homeCountry: 'United States',
    affiliatedGymMatch: /kill cliff/i,
    summary: 'Dutch kickboxing veteran refining punch-to-leg-kick combinations, high-guard pressure, and balance.',
  },
  {
    id: 'pcoach-ray-longo',
    name: 'Ray Longo',
    specialty: 'striking',
    level: 88,
    experienceYears: 25,
    monthlyFee: 9100,
    homeCity: 'Long Island',
    homeCountry: 'United States',
    affiliatedGymMatch: /serra-longo|team serra/i,
    summary: 'Direct, fundamentals-first boxing and corner coach known for tough pocket exchanges and honest adjustments.',
  },
  {
    id: 'pcoach-matt-hume',
    name: 'Matt Hume',
    specialty: 'all-around',
    level: 91,
    experienceYears: 29,
    monthlyFee: 11200,
    homeCity: 'Kirkland',
    homeCountry: 'United States',
    summary: 'Catch-wrestling and MMA pioneer celebrated for seamless transitions between striking, clinches, and finishes.',
  },
  {
    id: 'pcoach-mark-henry',
    name: 'Mark Henry',
    specialty: 'striking',
    level: 86,
    experienceYears: 20,
    monthlyFee: 8400,
    homeCity: 'Toms River',
    homeCountry: 'United States',
    summary: 'Detailed boxing strategist focused on feints, footwork traps, and high-volume combinations.',
  },
  {
    id: 'pcoach-robert-follis',
    name: 'Robert Follis',
    specialty: 'all-around',
    level: 85,
    experienceYears: 18,
    monthlyFee: 7900,
    homeCity: 'Las Vegas',
    homeCountry: 'United States',
    affiliatedGymMatch: /xtreme couture/i,
    summary: 'Respected tactical MMA mind remembered for structured sparring, calm cornering, and rounded camp preparation.',
  },
  {
    id: 'pcoach-eugene-bareman',
    name: 'Eugene Bareman',
    specialty: 'striking',
    level: 92,
    experienceYears: 19,
    monthlyFee: 11600,
    homeCity: 'Auckland',
    homeCountry: 'New Zealand',
    affiliatedGymMatch: /city kickboxing/i,
    summary: 'Modern feint-heavy kickboxing coach designing intelligent range traps, calf kicks, and disciplined counter game plans.',
  },
  {
    id: 'pcoach-daniel-leung-jkd',
    name: 'Sifu Daniel Leung',
    specialty: 'jkd',
    level: 82,
    experienceYears: 16,
    monthlyFee: 6800,
    homeCity: 'Hong Kong',
    homeCountry: 'China',
    affiliatedGymMatch: /dragon's way/i,
    summary: 'Jeet Kune Do specialist coaching intercepting timing, straight lead mechanics, trapping entries, and economical footwork for MMA.',
  },
];
