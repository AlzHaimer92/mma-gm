import type { DivisionId } from '../config/divisions';
import { ICE_CAGE_PROMOTION_ID, ONE_PROMOTION_ID, RIZIN_PROMOTION_ID } from '../config/regional';

export interface GlobalOrgSeedFighter {
  promotionId: string;
  name: string;
  nickname?: string;
  divisionId: DivisionId;
  country: string;
  countryCode: string;
  age: number;
  wins: number;
  losses: number;
  koWins?: number;
  subWins?: number;
  ovr: number;
  pot: number;
  popularity: number;
  isChampion?: boolean;
  style: 'striker' | 'wrestler' | 'grappler' | 'all-around';
  fightingBackground?: string;
}

export const ONE_ACTIVE_DIVISIONS: DivisionId[] = [
  'heavyweight',
  'light-heavyweight',
  'middleweight',
  'welterweight',
  'lightweight',
  'featherweight',
  'bantamweight',
  'flyweight',
  'womens-strawweight',
];

export const RIZIN_ACTIVE_DIVISIONS: DivisionId[] = [
  'heavyweight',
  'lightweight',
  'featherweight',
  'bantamweight',
  'flyweight',
  'womens-strawweight',
];

/**
 * Curated real MMA fighter seeds for ONE Championship, RIZIN Fighting Federation,
 * KSW, Cage Warriors, Ares FC, and ICE CAGE. Every entry has been checked against
 * public/data/snapshot-2026-10-01.json and src/core/data/pfl-roster.ts to avoid duplicates.
 */
export const GLOBAL_ORG_SEED_ROSTER: GlobalOrgSeedFighter[] = [
  // =========================================================================
  // ONE Championship
  // =========================================================================
  { promotionId: ONE_PROMOTION_ID, name: 'Oumar Kane', nickname: 'Reug Reug', divisionId: 'heavyweight', country: 'Senegal', countryCode: 'SN', age: 34, wins: 7, losses: 1, koWins: 4, subWins: 0, ovr: 79, pot: 82, popularity: 72, isChampion: true, style: 'wrestler' },
  { promotionId: ONE_PROMOTION_ID, name: 'Anatoly Malykhin', nickname: 'Sladkiy', divisionId: 'heavyweight', country: 'Russia', countryCode: 'RU', age: 38, wins: 14, losses: 1, koWins: 10, subWins: 4, ovr: 84, pot: 84, popularity: 76, style: 'all-around' },
  { promotionId: ONE_PROMOTION_ID, name: 'Arjan Bhullar', nickname: 'Singh', divisionId: 'heavyweight', country: 'Canada', countryCode: 'CA', age: 40, wins: 11, losses: 3, koWins: 4, subWins: 0, ovr: 73, pot: 73, popularity: 56, style: 'wrestler' },
  { promotionId: ONE_PROMOTION_ID, name: 'Ben Tynan', nickname: 'Vanilla Thunder', divisionId: 'heavyweight', country: 'Canada', countryCode: 'CA', age: 32, wins: 6, losses: 0, koWins: 2, subWins: 3, ovr: 72, pot: 78, popularity: 48, style: 'wrestler' },
  { promotionId: ONE_PROMOTION_ID, name: 'Kang Ji Won', nickname: 'Mighty Warrior', divisionId: 'heavyweight', country: 'South Korea', countryCode: 'KR', age: 31, wins: 7, losses: 2, koWins: 7, subWins: 0, ovr: 71, pot: 76, popularity: 46, style: 'striker' },

  { promotionId: ONE_PROMOTION_ID, name: 'Christian Lee', nickname: 'The Warrior', divisionId: 'lightweight', country: 'Singapore', countryCode: 'SG', age: 28, wins: 17, losses: 4, koWins: 12, subWins: 4, ovr: 83, pot: 88, popularity: 80, isChampion: true, style: 'all-around' },
  { promotionId: ONE_PROMOTION_ID, name: 'Ok Rae Yoon', divisionId: 'lightweight', country: 'South Korea', countryCode: 'KR', age: 35, wins: 17, losses: 4, koWins: 6, subWins: 1, ovr: 78, pot: 79, popularity: 62, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'Alibeg Rasulov', divisionId: 'lightweight', country: 'Turkey', countryCode: 'TR', age: 33, wins: 14, losses: 0, koWins: 6, subWins: 4, ovr: 79, pot: 82, popularity: 56, style: 'wrestler' },
  { promotionId: ONE_PROMOTION_ID, name: 'Dagi Arslanaliev', divisionId: 'lightweight', country: 'Turkey', countryCode: 'TR', age: 32, wins: 9, losses: 2, koWins: 7, subWins: 2, ovr: 77, pot: 80, popularity: 56, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'Shinya Aoki', nickname: 'Tobikan Judan', divisionId: 'lightweight', country: 'Japan', countryCode: 'JP', age: 43, wins: 48, losses: 11, koWins: 4, subWins: 31, ovr: 72, pot: 72, popularity: 78, style: 'grappler' },

  { promotionId: ONE_PROMOTION_ID, name: 'Zebaztian Kadestam', nickname: 'The Bandit', divisionId: 'welterweight', country: 'Sweden', countryCode: 'SE', age: 36, wins: 15, losses: 7, koWins: 13, subWins: 0, ovr: 78, pot: 79, popularity: 64, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'Roberto Soldic', nickname: 'Robocop', divisionId: 'welterweight', country: 'Croatia', countryCode: 'HR', age: 31, wins: 21, losses: 4, koWins: 18, subWins: 1, ovr: 81, pot: 85, popularity: 78, style: 'striker' },

  { promotionId: ONE_PROMOTION_ID, name: 'Tang Kai', divisionId: 'featherweight', country: 'China', countryCode: 'CN', age: 30, wins: 19, losses: 2, koWins: 14, subWins: 0, ovr: 82, pot: 86, popularity: 70, isChampion: true, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'Thanh Le', divisionId: 'featherweight', country: 'United States', countryCode: 'US', age: 40, wins: 14, losses: 4, koWins: 12, subWins: 1, ovr: 79, pot: 79, popularity: 66, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'Garry Tonon', nickname: 'The Lion Killer', divisionId: 'featherweight', country: 'United States', countryCode: 'US', age: 35, wins: 9, losses: 2, koWins: 2, subWins: 6, ovr: 78, pot: 80, popularity: 72, style: 'grappler' },
  { promotionId: ONE_PROMOTION_ID, name: 'Shamil Gasanov', nickname: 'The Cobra', divisionId: 'featherweight', country: 'Russia', countryCode: 'RU', age: 30, wins: 16, losses: 1, koWins: 2, subWins: 10, ovr: 78, pot: 84, popularity: 54, style: 'grappler' },
  { promotionId: ONE_PROMOTION_ID, name: 'Martin Nguyen', nickname: 'The Situ-Asian', divisionId: 'featherweight', country: 'Australia', countryCode: 'AU', age: 37, wins: 15, losses: 7, koWins: 10, subWins: 3, ovr: 74, pot: 74, popularity: 64, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'Ilya Freymanov', divisionId: 'featherweight', country: 'Russia', countryCode: 'RU', age: 30, wins: 12, losses: 3, koWins: 7, subWins: 3, ovr: 75, pot: 80, popularity: 50, style: 'striker' },

  { promotionId: ONE_PROMOTION_ID, name: 'Fabricio Andrade', nickname: 'Wonder Boy', divisionId: 'bantamweight', country: 'Brazil', countryCode: 'BR', age: 29, wins: 10, losses: 2, koWins: 6, subWins: 2, ovr: 82, pot: 88, popularity: 74, isChampion: true, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'John Lineker', nickname: 'Hands of Stone', divisionId: 'bantamweight', country: 'Brazil', countryCode: 'BR', age: 36, wins: 37, losses: 11, koWins: 18, subWins: 4, ovr: 78, pot: 78, popularity: 74, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'Kwon Won Il', nickname: 'Pretty Boy', divisionId: 'bantamweight', country: 'South Korea', countryCode: 'KR', age: 31, wins: 14, losses: 5, koWins: 12, subWins: 0, ovr: 77, pot: 81, popularity: 60, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'Stephen Loman', nickname: 'The Sniper', divisionId: 'bantamweight', country: 'Philippines', countryCode: 'PH', age: 31, wins: 17, losses: 3, koWins: 6, subWins: 2, ovr: 77, pot: 81, popularity: 58, style: 'all-around' },
  { promotionId: ONE_PROMOTION_ID, name: 'Enkh-Orgil Baatarkhuu', divisionId: 'bantamweight', country: 'Mongolia', countryCode: 'MN', age: 37, wins: 12, losses: 3, koWins: 3, subWins: 4, ovr: 76, pot: 78, popularity: 50, style: 'wrestler' },

  { promotionId: ONE_PROMOTION_ID, name: 'Yuya Wakamatsu', nickname: 'Little Piranha', divisionId: 'flyweight', country: 'Japan', countryCode: 'JP', age: 31, wins: 18, losses: 6, koWins: 12, subWins: 0, ovr: 80, pot: 84, popularity: 68, isChampion: true, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'Adriano Moraes', nickname: 'Mikinho', divisionId: 'flyweight', country: 'Brazil', countryCode: 'BR', age: 37, wins: 21, losses: 5, koWins: 4, subWins: 11, ovr: 80, pot: 80, popularity: 74, style: 'grappler' },
  { promotionId: ONE_PROMOTION_ID, name: 'Kairat Akhmetov', nickname: 'The Kazakh', divisionId: 'flyweight', country: 'Kazakhstan', countryCode: 'KZ', age: 38, wins: 30, losses: 2, koWins: 5, subWins: 11, ovr: 78, pot: 78, popularity: 60, style: 'wrestler' },
  { promotionId: ONE_PROMOTION_ID, name: 'Reece McLaren', nickname: 'Lightning', divisionId: 'flyweight', country: 'Australia', countryCode: 'AU', age: 35, wins: 18, losses: 9, koWins: 3, subWins: 10, ovr: 76, pot: 77, popularity: 56, style: 'grappler' },
  { promotionId: ONE_PROMOTION_ID, name: 'Danny Kingad', nickname: 'The King', divisionId: 'flyweight', country: 'Philippines', countryCode: 'PH', age: 31, wins: 15, losses: 4, koWins: 1, subWins: 2, ovr: 76, pot: 80, popularity: 60, style: 'all-around' },
  { promotionId: ONE_PROMOTION_ID, name: 'Jarred Brooks', nickname: 'The Monkey God', divisionId: 'flyweight', country: 'United States', countryCode: 'US', age: 33, wins: 21, losses: 4, koWins: 2, subWins: 6, ovr: 80, pot: 82, popularity: 66, style: 'wrestler' },
  { promotionId: ONE_PROMOTION_ID, name: 'Joshua Pacio', nickname: 'The Passion', divisionId: 'flyweight', country: 'Philippines', countryCode: 'PH', age: 30, wins: 22, losses: 4, koWins: 8, subWins: 9, ovr: 79, pot: 83, popularity: 70, style: 'all-around' },

  { promotionId: ONE_PROMOTION_ID, name: 'Stamp Fairtex', divisionId: 'womens-strawweight', country: 'Thailand', countryCode: 'TH', age: 29, wins: 11, losses: 2, koWins: 5, subWins: 2, ovr: 82, pot: 87, popularity: 86, isChampion: true, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'Denice Zamboanga', nickname: 'The Menace', divisionId: 'womens-strawweight', country: 'Philippines', countryCode: 'PH', age: 29, wins: 12, losses: 2, koWins: 3, subWins: 3, ovr: 79, pot: 84, popularity: 68, style: 'all-around' },
  { promotionId: ONE_PROMOTION_ID, name: 'Xiong Jing Nan', nickname: 'The Panda', divisionId: 'womens-strawweight', country: 'China', countryCode: 'CN', age: 38, wins: 19, losses: 2, koWins: 11, subWins: 1, ovr: 81, pot: 81, popularity: 72, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'Ham Seo Hee', nickname: 'Hamzzang', divisionId: 'womens-strawweight', country: 'South Korea', countryCode: 'KR', age: 39, wins: 26, losses: 9, koWins: 4, subWins: 3, ovr: 76, pot: 76, popularity: 64, style: 'striker' },
  { promotionId: ONE_PROMOTION_ID, name: 'Chihiro Sawada', divisionId: 'womens-strawweight', country: 'Japan', countryCode: 'JP', age: 28, wins: 9, losses: 0, koWins: 0, subWins: 3, ovr: 75, pot: 82, popularity: 54, style: 'wrestler' },

  // =========================================================================
  // RIZIN Fighting Federation
  // =========================================================================
  { promotionId: RIZIN_PROMOTION_ID, name: 'Mikio Ueda', divisionId: 'heavyweight', country: 'Japan', countryCode: 'JP', age: 31, wins: 5, losses: 1, koWins: 4, subWins: 0, ovr: 74, pot: 80, popularity: 60, isChampion: true, style: 'striker' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Shoma Shibisai', divisionId: 'heavyweight', country: 'Japan', countryCode: 'JP', age: 35, wins: 10, losses: 4, koWins: 5, subWins: 3, ovr: 71, pot: 73, popularity: 50, style: 'grappler' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Satoshi Ishii', divisionId: 'heavyweight', country: 'Japan', countryCode: 'JP', age: 39, wins: 25, losses: 13, koWins: 3, subWins: 11, ovr: 70, pot: 70, popularity: 62, style: 'grappler' },

  { promotionId: RIZIN_PROMOTION_ID, name: 'Roberto de Souza', nickname: 'Satoshi', divisionId: 'lightweight', country: 'Brazil', countryCode: 'BR', age: 37, wins: 18, losses: 3, koWins: 6, subWins: 10, ovr: 82, pot: 83, popularity: 76, isChampion: true, style: 'grappler' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Luiz Gustavo', nickname: 'Killer', divisionId: 'lightweight', country: 'Brazil', countryCode: 'BR', age: 30, wins: 14, losses: 3, koWins: 8, subWins: 2, ovr: 77, pot: 82, popularity: 60, style: 'striker' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Johnny Case', nickname: 'Hollywood', divisionId: 'lightweight', country: 'United States', countryCode: 'US', age: 37, wins: 28, losses: 10, koWins: 19, subWins: 4, ovr: 75, pot: 75, popularity: 58, style: 'striker' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Koji Takeda', divisionId: 'lightweight', country: 'Japan', countryCode: 'JP', age: 31, wins: 17, losses: 7, koWins: 2, subWins: 3, ovr: 74, pot: 78, popularity: 56, style: 'wrestler' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Kim Kyung Pyo', divisionId: 'lightweight', country: 'South Korea', countryCode: 'KR', age: 34, wins: 14, losses: 5, koWins: 7, subWins: 4, ovr: 74, pot: 77, popularity: 52, style: 'all-around' },

  { promotionId: RIZIN_PROMOTION_ID, name: 'Kleber Koike', divisionId: 'featherweight', country: 'Brazil', countryCode: 'BR', age: 37, wins: 34, losses: 7, koWins: 2, subWins: 29, ovr: 81, pot: 82, popularity: 76, isChampion: true, style: 'grappler' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Chihiro Suzuki', divisionId: 'featherweight', country: 'Japan', countryCode: 'JP', age: 27, wins: 14, losses: 4, koWins: 8, subWins: 1, ovr: 79, pot: 86, popularity: 80, style: 'striker' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Mikuru Asakura', divisionId: 'featherweight', country: 'Japan', countryCode: 'JP', age: 34, wins: 17, losses: 5, koWins: 8, subWins: 1, ovr: 77, pot: 78, popularity: 88, style: 'striker' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Karshyga Dautbek', divisionId: 'featherweight', country: 'Kazakhstan', countryCode: 'KZ', age: 32, wins: 17, losses: 3, koWins: 14, subWins: 0, ovr: 77, pot: 82, popularity: 54, style: 'striker' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Masanori Kanehara', divisionId: 'featherweight', country: 'Japan', countryCode: 'JP', age: 43, wins: 31, losses: 14, koWins: 10, subWins: 10, ovr: 72, pot: 72, popularity: 64, style: 'all-around' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Vugar Karamov', divisionId: 'featherweight', country: 'Azerbaijan', countryCode: 'AZ', age: 34, wins: 20, losses: 5, koWins: 8, subWins: 9, ovr: 76, pot: 79, popularity: 56, style: 'grappler' },

  { promotionId: RIZIN_PROMOTION_ID, name: 'Naoki Inoue', divisionId: 'bantamweight', country: 'Japan', countryCode: 'JP', age: 29, wins: 19, losses: 4, koWins: 3, subWins: 11, ovr: 80, pot: 86, popularity: 70, isChampion: true, style: 'all-around' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Yuki Motoya', divisionId: 'bantamweight', country: 'Japan', countryCode: 'JP', age: 37, wins: 36, losses: 12, koWins: 7, subWins: 14, ovr: 76, pot: 76, popularity: 68, style: 'grappler' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Soo Chul Kim', divisionId: 'bantamweight', country: 'South Korea', countryCode: 'KR', age: 34, wins: 23, losses: 8, koWins: 10, subWins: 3, ovr: 76, pot: 78, popularity: 64, style: 'all-around' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Kazuma Kuramoto', divisionId: 'bantamweight', country: 'Japan', countryCode: 'JP', age: 39, wins: 12, losses: 4, koWins: 5, subWins: 0, ovr: 73, pot: 73, popularity: 54, style: 'wrestler' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Shinobu Ota', divisionId: 'bantamweight', country: 'Japan', countryCode: 'JP', age: 32, wins: 7, losses: 4, koWins: 2, subWins: 2, ovr: 74, pot: 80, popularity: 64, style: 'wrestler' },

  { promotionId: RIZIN_PROMOTION_ID, name: 'Hiromasa Ougikubo', divisionId: 'flyweight', country: 'Japan', countryCode: 'JP', age: 39, wins: 27, losses: 8, koWins: 1, subWins: 6, ovr: 76, pot: 76, popularity: 68, isChampion: true, style: 'wrestler' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Makoto Shinryu', nickname: 'Takahashi', divisionId: 'flyweight', country: 'Japan', countryCode: 'JP', age: 26, wins: 18, losses: 3, koWins: 1, subWins: 4, ovr: 78, pot: 86, popularity: 68, style: 'grappler' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'John Dodson', nickname: 'The Magician', divisionId: 'flyweight', country: 'United States', countryCode: 'US', age: 42, wins: 24, losses: 14, koWins: 11, subWins: 2, ovr: 74, pot: 74, popularity: 70, style: 'striker' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Ryo Fukuda', divisionId: 'flyweight', country: 'Japan', countryCode: 'JP', age: 34, wins: 14, losses: 4, koWins: 4, subWins: 2, ovr: 73, pot: 77, popularity: 50, style: 'striker' },

  { promotionId: RIZIN_PROMOTION_ID, name: 'Seika Izawa', divisionId: 'womens-strawweight', country: 'Japan', countryCode: 'JP', age: 29, wins: 15, losses: 0, koWins: 1, subWins: 8, ovr: 82, pot: 88, popularity: 76, isChampion: true, style: 'grappler' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Rena Kubota', nickname: 'RENA', divisionId: 'womens-strawweight', country: 'Japan', countryCode: 'JP', age: 35, wins: 14, losses: 5, koWins: 7, subWins: 2, ovr: 75, pot: 76, popularity: 80, style: 'striker' },
  { promotionId: RIZIN_PROMOTION_ID, name: 'Si Woo Park', divisionId: 'womens-strawweight', country: 'South Korea', countryCode: 'KR', age: 35, wins: 12, losses: 6, koWins: 3, subWins: 0, ovr: 73, pot: 75, popularity: 52, style: 'striker' },

  // =========================================================================
  // KSW (real European MMA stars)
  // =========================================================================
  { promotionId: 'rp-ksw', name: 'Adrian Bartosinski', nickname: 'Bartos', divisionId: 'welterweight', country: 'Poland', countryCode: 'PL', age: 31, wins: 16, losses: 1, koWins: 11, subWins: 1, ovr: 80, pot: 84, popularity: 70, isChampion: true, style: 'striker' },
  { promotionId: 'rp-ksw', name: 'Pawel Pawlak', nickname: 'Plastinho', divisionId: 'middleweight', country: 'Poland', countryCode: 'PL', age: 37, wins: 24, losses: 4, koWins: 11, subWins: 3, ovr: 78, pot: 79, popularity: 66, isChampion: true, style: 'all-around' },
  { promotionId: 'rp-ksw', name: 'Piotr Kuberski', nickname: 'Qbear', divisionId: 'middleweight', country: 'Poland', countryCode: 'PL', age: 38, wins: 15, losses: 1, koWins: 13, subWins: 0, ovr: 77, pot: 78, popularity: 60, style: 'striker' },
  { promotionId: 'rp-ksw', name: 'Mamed Khalidov', divisionId: 'middleweight', country: 'Poland', countryCode: 'PL', age: 46, wins: 38, losses: 8, koWins: 17, subWins: 17, ovr: 74, pot: 74, popularity: 82, style: 'all-around' },
  { promotionId: 'rp-ksw', name: 'Damian Janikowski', divisionId: 'middleweight', country: 'Poland', countryCode: 'PL', age: 37, wins: 10, losses: 7, koWins: 5, subWins: 1, ovr: 71, pot: 72, popularity: 64, style: 'wrestler' },
  { promotionId: 'rp-ksw', name: 'Marian Ziolkowski', nickname: 'Golden Boy', divisionId: 'lightweight', country: 'Poland', countryCode: 'PL', age: 36, wins: 25, losses: 9, koWins: 6, subWins: 13, ovr: 74, pot: 75, popularity: 64, style: 'all-around' },
  { promotionId: 'rp-ksw', name: 'Artur Szczepaniak', divisionId: 'welterweight', country: 'Poland', countryCode: 'PL', age: 30, wins: 12, losses: 3, koWins: 6, subWins: 3, ovr: 73, pot: 80, popularity: 52, style: 'all-around' },

  // =========================================================================
  // Cage Warriors
  // =========================================================================
  { promotionId: 'rp-cage-warriors', name: 'George Hardwick', divisionId: 'lightweight', country: 'England', countryCode: 'GB', age: 29, wins: 13, losses: 2, koWins: 5, subWins: 4, ovr: 74, pot: 82, popularity: 58, isChampion: true, style: 'all-around' },
  { promotionId: 'rp-cage-warriors', name: 'Tobias Harila', nickname: 'Bad Intention', divisionId: 'featherweight', country: 'Sweden', countryCode: 'SE', age: 32, wins: 12, losses: 4, koWins: 8, subWins: 1, ovr: 70, pot: 76, popularity: 56, style: 'striker' },
  { promotionId: 'rp-cage-warriors', name: 'Liam Gittins', nickname: 'Nightmare', divisionId: 'bantamweight', country: 'England', countryCode: 'GB', age: 29, wins: 12, losses: 4, koWins: 3, subWins: 4, ovr: 71, pot: 78, popularity: 50, isChampion: true, style: 'all-around' },
  { promotionId: 'rp-cage-warriors', name: 'James Hendin', nickname: 'Honeybadger', divisionId: 'featherweight', country: 'England', countryCode: 'GB', age: 31, wins: 9, losses: 3, koWins: 2, subWins: 3, ovr: 68, pot: 74, popularity: 46, style: 'wrestler' },
  { promotionId: 'rp-cage-warriors', name: 'Jordan Vucenic', nickname: 'The Epidemic', divisionId: 'featherweight', country: 'England', countryCode: 'GB', age: 30, wins: 13, losses: 3, koWins: 2, subWins: 7, ovr: 73, pot: 80, popularity: 56, style: 'grappler' },

  // =========================================================================
  // Ares FC
  // =========================================================================
  { promotionId: 'rp-ares-fc', name: 'Baysangur Chamsoudinov', nickname: 'Baki', divisionId: 'welterweight', country: 'France', countryCode: 'FR', age: 25, wins: 8, losses: 0, koWins: 3, subWins: 0, ovr: 76, pot: 88, popularity: 74, isChampion: true, style: 'wrestler' },
  { promotionId: 'rp-ares-fc', name: 'Amiran Gogoladze', nickname: 'The Sniper', divisionId: 'welterweight', country: 'Georgia', countryCode: 'GE', age: 28, wins: 14, losses: 3, koWins: 7, subWins: 3, ovr: 73, pot: 81, popularity: 48, style: 'striker' },

  // =========================================================================
  // ICE CAGE (Finland)
  // =========================================================================
  { promotionId: ICE_CAGE_PROMOTION_ID, name: 'Makwan Amirkhani', nickname: 'Mr. Finland', divisionId: 'featherweight', country: 'Finland', countryCode: 'FI', age: 37, wins: 17, losses: 10, koWins: 1, subWins: 12, ovr: 69, pot: 69, popularity: 74, style: 'grappler' },
];
