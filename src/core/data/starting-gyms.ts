import type { SaveGame } from '../types/save';
import { DRAGONS_WAY_ACADEMY_ID, NICK_DIAZ_ACADEMY_ID } from './real-gyms-coaches';

export interface StartingGymOption {
  /** Key stored on CreatedFighterDraft ('auto' for automatic local assignment). */
  key: string;
  name: string;
  city: string;
  country: string;
  disciplines: string;
  coaches: string;
  strengths: string;
  match?: RegExp;
  exactGymId?: string;
}

/** Curated real-world starting gyms available identically for Player Fighter 1 and Player Fighter 2. */
export const STARTING_GYM_OPTIONS: StartingGymOption[] = [
  {
    key: 'auto',
    name: 'Auto-assign local gym',
    city: 'Nearby',
    country: 'Home Country',
    disciplines: 'All-around MMA',
    coaches: 'Local staff',
    strengths: 'Automatically places your fighter at an open gym in their home country.',
  },
  {
    key: 'nick-diaz-academy',
    name: 'Nick Diaz Academy',
    city: 'Stockton',
    country: 'United States',
    disciplines: 'Stockton Pressure Fighting, Volume Boxing, Gracie Jiu-Jitsu, Cardio & Durability',
    coaches: 'Randy Spence (Head Trainer), Nick Diaz (Academy Coach)',
    strengths: 'Stockton home of relentless forward pressure, volume boxing, body punching, composure under fire, endless cardio, and gritty submission chains.',
    exactGymId: NICK_DIAZ_ACADEMY_ID,
    match: /nick diaz academy/i,
  },
  {
    key: 'dragons-way-academy',
    name: "Dragon's Way Martial Arts Academy",
    city: 'Hong Kong',
    country: 'China',
    disciplines: 'Jeet Kune Do (JKD), Intercepting Striking, Hand Trapping, Footwork',
    coaches: 'Sifu Raymond Cheung (JKD Head Coach, OVR 95)',
    strengths: 'Elite Hong Kong JKD academy specializing in timing, intercepting strikes, economical footwork, trapping, and tactical range control.',
    exactGymId: DRAGONS_WAY_ACADEMY_ID,
    match: /dragon's way martial arts academy/i,
  },
  {
    key: 'att',
    name: 'American Top Team',
    city: 'Coconut Creek',
    country: 'United States',
    disciplines: 'MMA, Wrestling, Muay Thai, BJJ',
    coaches: 'Mike Brown, Conan Silveira',
    strengths: 'Deep championship sparring room with elite coaches across every phase.',
    match: /^american top team$/i,
  },
  {
    key: 'aka',
    name: 'AKA (American Kickboxing Academy)',
    city: 'San Jose',
    country: 'United States',
    disciplines: 'Wrestling, Kickboxing, Sambo',
    coaches: 'Javier Mendez',
    strengths: 'Relentless chain wrestling paired with disciplined kickboxing fundamentals.',
    match: /^aka/i,
  },
  {
    key: 'tristar',
    name: 'Tristar Gym',
    city: 'Montreal',
    country: 'Canada',
    disciplines: 'MMA, Boxing, Wrestling, BJJ',
    coaches: 'Firas Zahabi',
    strengths: 'Analytical game planning, distance control, and clean transitional grappling.',
    match: /^tristar gym/i,
  },
  {
    key: 'city-kickboxing',
    name: 'City Kickboxing',
    city: 'Auckland',
    country: 'New Zealand',
    disciplines: 'Kickboxing, Feint Boxing, MMA',
    coaches: 'Eugene Bareman',
    strengths: 'Tactical range traps, calf kicks, and sharp counter-striking systems.',
    match: /^city kickboxing/i,
  },
  {
    key: 'kill-cliff',
    name: 'Kill Cliff FC',
    city: 'Deerfield Beach',
    country: 'United States',
    disciplines: 'Dutch Kickboxing, Wrestling, BJJ',
    coaches: 'Henri Hooft, Greg Jones',
    strengths: 'High-pace Dutch striking combined with physical wrestling pressure.',
    match: /^kill cliff/i,
  },
  {
    key: 'xtreme-couture',
    name: 'Xtreme Couture',
    city: 'Las Vegas',
    country: 'United States',
    disciplines: 'Wrestling, Boxing, MMA',
    coaches: 'Eric Nicksick, Dewey Cooper',
    strengths: 'Adaptable fight-week preparation and strong Las Vegas sparring depth.',
    match: /^xtreme couture/i,
  },
  {
    key: 'syndicate',
    name: 'Syndicate MMA',
    city: 'Las Vegas',
    country: 'United States',
    disciplines: 'Striking, BJJ, Wrestling',
    coaches: 'John Wood',
    strengths: 'Balanced Vegas camp with steady technical coaching and strong team culture.',
    match: /^syndicate mma - las vegas|^syndicate mma$/i,
  },
  {
    key: 'jackson-wink',
    name: 'Jackson Wink MMA Academy',
    city: 'Albuquerque',
    country: 'United States',
    disciplines: 'MMA Tactics, Kickboxing, Wrestling',
    coaches: 'Greg Jackson, Mike Winkeljohn',
    strengths: 'Veteran high-altitude camp known for inventive matchup-specific game plans.',
    match: /^jackson wink/i,
  },
  {
    key: 'serra-longo',
    name: 'Serra-Longo Fight Team',
    city: 'Long Island',
    country: 'United States',
    disciplines: 'Boxing, Wrestling, BJJ',
    coaches: 'Ray Longo, Matt Serra',
    strengths: 'No-nonsense pocket boxing, cardio conditioning, and championship cornering.',
    match: /^serra-longo|^team serra\/longo/i,
  },
  {
    key: 'fighting-nerds',
    name: 'The Fighting Nerds',
    city: 'Sao Paulo',
    country: 'Brazil',
    disciplines: 'Striking, BJJ, Tactical MMA',
    coaches: 'Pablo Sucupira',
    strengths: 'Modern tape-study preparation, crisp counters, and explosive finishing instincts.',
    match: /^the fighting nerds/i,
  },
  {
    key: 'nova-uniao',
    name: 'Nova Uniao',
    city: 'Rio de Janeiro',
    country: 'Brazil',
    disciplines: 'BJJ, Muay Thai, Takedown Defense',
    coaches: 'Andre Pederneiras',
    strengths: 'Classic Brazilian striking and submission lineage with top takedown defense.',
    match: /^nova uni/i,
  },
  {
    key: 'chute-boxe',
    name: 'Chute Boxe',
    city: 'Curitiba',
    country: 'Brazil',
    disciplines: 'Muay Thai, BJJ, Pressure Fighting',
    coaches: 'Diego Lima',
    strengths: 'Fearless forward pressure, vicious knees/elbows, and aggressive finishing grit.',
    match: /^chute boxe/i,
  },
  {
    key: 'team-alpha-male',
    name: 'Team Alpha Male',
    city: 'Sacramento',
    country: 'United States',
    disciplines: 'Wrestling, Scramble MMA, Boxing',
    coaches: 'Urijah Faber',
    strengths: 'High-tempo scrambles, fast entries, and tough smaller-weight sparring partners.',
    match: /^team alpha male/i,
  },
  {
    key: 'roufusport',
    name: 'Roufusport',
    city: 'Milwaukee',
    country: 'United States',
    disciplines: 'Kickboxing, Muay Thai, MMA',
    coaches: 'Duke Roufus',
    strengths: 'Creative striking combinations, body kicks, and fluid distance work.',
    match: /^roufusport/i,
  },
  {
    key: 'elevation',
    name: 'Elevation Fight Team',
    city: 'Denver',
    country: 'United States',
    disciplines: 'Wrestling, Striking, Conditioning',
    coaches: 'Christian Allen, Eliot Marshall',
    strengths: 'Mile-high cardio conditioning paired with disciplined modern MMA structure.',
    match: /^elevation fight team/i,
  },
  {
    key: 'sbg-ireland',
    name: 'SBG Ireland',
    city: 'Dublin',
    country: 'Ireland',
    disciplines: 'BJJ, Movement Striking, MMA',
    coaches: 'John Kavanagh',
    strengths: 'Fundamentals-based grappling and creative stance/range problem solving.',
    match: /^sbg ireland/i,
  },
  {
    key: 'allstars',
    name: 'Allstars Training Center',
    city: 'Stockholm',
    country: 'Sweden',
    disciplines: 'Wrestling, Boxing, MMA',
    coaches: 'Andreas Michael',
    strengths: 'Nordic powerhouse producing tough wrestlers and sharp European strikers.',
    match: /^allstars training center/i,
  },
  {
    key: 'tiger-muay-thai',
    name: 'Tiger Muay Thai',
    city: 'Phuket',
    country: 'Thailand',
    disciplines: 'Muay Thai, Kickboxing, Wrestling',
    coaches: 'George Hickman',
    strengths: 'International camp refining kicks, knees, clinch elbows, and pace.',
    match: /^tiger muay thai/i,
  },
  {
    key: 'bangtao',
    name: 'Bangtao Muay Thai & MMA',
    city: 'Phuket',
    country: 'Thailand',
    disciplines: 'Muay Thai, Wrestling, BJJ',
    coaches: 'George Hickman, Frank Hickman',
    strengths: 'World-class striking paired with strong wrestling and modern conditioning.',
    match: /^bangtao muay thai/i,
  },
  {
    key: 'gb-gym',
    name: 'GB Gym Helsinki',
    city: 'Helsinki',
    country: 'Finland',
    disciplines: 'MMA, Muay Thai, BJJ',
    coaches: 'Finnish national coaching staff',
    strengths: 'Finland\'s flagship MMA room with steady all-around camp structure.',
    match: /gb gym/i,
  },
  {
    key: 'sigma-jiu-jitsu',
    name: 'Sigma Jiu-Jitsu',
    city: 'Tampere',
    country: 'Finland',
    disciplines: 'BJJ, Submission Grappling, MMA',
    coaches: 'Tommi Pulkkanen',
    strengths: 'Sharp submission-focused coaching rooted in Tampere grappling culture.',
    match: /sigma jiu/i,
  },
  {
    key: 'finnfighters',
    name: "Finnfighters' Gym",
    city: 'Turku',
    country: 'Finland',
    disciplines: 'MMA, Wrestling, Grappling',
    coaches: 'Turku veteran coaches',
    strengths: 'Historic Finnish academy known for gritty grappling and durable competitors.',
    match: /finnfighters/i,
  },
];

export function resolveStartingGymId(save: SaveGame, choiceKey: string | null | undefined): string | null {
  if (!choiceKey || choiceKey === 'auto') return null;
  // Direct gym id match (e.g., when picked from live save gyms in AddFighter).
  if (save.gyms[choiceKey]) return choiceKey;
  const option = STARTING_GYM_OPTIONS.find((o) => o.key === choiceKey);
  if (!option) return null;
  if (option.exactGymId && save.gyms[option.exactGymId]) return option.exactGymId;
  if (option.match) {
    const found = Object.values(save.gyms).find((g) => option.match!.test(g.name));
    if (found) return found.id;
  }
  return null;
}
