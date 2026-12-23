import type { DivisionId } from '../config/divisions';

export interface PflSeedFighter {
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
  formerBellator?: boolean;
}

/**
 * Curated seed roster for PFL (including former Bellator fighters, champions,
 * veterans, mid-tier pros, and rising prospects across men's and women's divisions).
 * Every entry has been checked against public/data/snapshot-2026-10-01.json to ensure zero duplicates.
 */
export const PFL_SEED_ROSTER: PflSeedFighter[] = [
  // Heavyweight
  { name: 'Francis Ngannou', nickname: 'The Predator', divisionId: 'heavyweight', country: 'Cameroon', countryCode: 'CM', age: 39, wins: 18, losses: 3, koWins: 13, subWins: 4, ovr: 86, pot: 86, popularity: 92, isChampion: true, style: 'striker' },
  { name: 'Renan Ferreira', nickname: 'Problema', divisionId: 'heavyweight', country: 'Brazil', countryCode: 'BR', age: 36, wins: 13, losses: 4, koWins: 11, subWins: 1, ovr: 79, pot: 80, popularity: 66, style: 'striker' },
  { name: 'Denis Goltsov', nickname: 'The Russian Bogatyr', divisionId: 'heavyweight', country: 'Russia', countryCode: 'RU', age: 35, wins: 36, losses: 8, koWins: 16, subWins: 11, ovr: 80, pot: 80, popularity: 62, style: 'all-around' },
  { name: 'Vadim Nemkov', divisionId: 'heavyweight', country: 'Russia', countryCode: 'RU', age: 34, wins: 18, losses: 2, koWins: 11, subWins: 3, ovr: 85, pot: 86, popularity: 74, style: 'all-around', formerBellator: true },
  { name: 'Oleg Popov', divisionId: 'heavyweight', country: 'Russia', countryCode: 'RU', age: 34, wins: 20, losses: 2, koWins: 9, subWins: 3, ovr: 77, pot: 78, popularity: 48, style: 'wrestler' },
  { name: 'Valentin Moldavsky', divisionId: 'heavyweight', country: 'Russia', countryCode: 'RU', age: 34, wins: 13, losses: 4, koWins: 1, subWins: 3, ovr: 78, pot: 79, popularity: 54, style: 'wrestler', formerBellator: true },
  { name: 'Linton Vassell', nickname: 'The Swarm', divisionId: 'heavyweight', country: 'England', countryCode: 'GB', age: 42, wins: 25, losses: 9, koWins: 10, subWins: 8, ovr: 74, pot: 74, popularity: 52, style: 'grappler', formerBellator: true },
  { name: 'Tim Johnson', divisionId: 'heavyweight', country: 'United States', countryCode: 'US', age: 40, wins: 18, losses: 10, koWins: 10, subWins: 2, ovr: 72, pot: 72, popularity: 44, style: 'wrestler', formerBellator: true },
  { name: 'Bruno Cappelozza', divisionId: 'heavyweight', country: 'Brazil', countryCode: 'BR', age: 37, wins: 15, losses: 7, koWins: 14, subWins: 0, ovr: 74, pot: 74, popularity: 50, style: 'striker' },
  { name: 'Ryan Bader', nickname: 'Darth', divisionId: 'heavyweight', country: 'United States', countryCode: 'US', age: 42, wins: 31, losses: 8, koWins: 13, subWins: 3, ovr: 77, pot: 77, popularity: 72, style: 'wrestler', formerBellator: true },

  // Light Heavyweight
  { name: 'Corey Anderson', nickname: 'Overtime', divisionId: 'light-heavyweight', country: 'United States', countryCode: 'US', age: 36, wins: 18, losses: 6, koWins: 8, subWins: 0, ovr: 82, pot: 82, popularity: 68, isChampion: true, style: 'wrestler', formerBellator: true },
  { name: 'Dovlet Yagshimuradov', divisionId: 'light-heavyweight', country: 'Turkmenistan', countryCode: 'TM', age: 36, wins: 25, losses: 7, koWins: 14, subWins: 4, ovr: 80, pot: 81, popularity: 56, style: 'striker' },
  { name: 'Impa Kasanganay', nickname: 'Tshilobo', divisionId: 'light-heavyweight', country: 'United States', countryCode: 'US', age: 32, wins: 18, losses: 5, koWins: 5, subWins: 3, ovr: 78, pot: 81, popularity: 60, style: 'all-around' },
  { name: 'Rob Wilkinson', nickname: 'Razor', divisionId: 'light-heavyweight', country: 'Australia', countryCode: 'AU', age: 34, wins: 19, losses: 3, koWins: 10, subWins: 7, ovr: 77, pot: 78, popularity: 54, style: 'all-around' },
  { name: 'Josh Silveira', divisionId: 'light-heavyweight', country: 'United States', countryCode: 'US', age: 33, wins: 13, losses: 4, koWins: 5, subWins: 6, ovr: 74, pot: 78, popularity: 48, style: 'grappler' },
  { name: 'Antonio Carlos Junior', nickname: 'Cara de Sapato', divisionId: 'light-heavyweight', country: 'Brazil', countryCode: 'BR', age: 36, wins: 16, losses: 6, koWins: 1, subWins: 11, ovr: 76, pot: 76, popularity: 58, style: 'grappler' },
  { name: 'Phil Davis', nickname: 'Mr. Wonderful', divisionId: 'light-heavyweight', country: 'United States', countryCode: 'US', age: 41, wins: 24, losses: 7, koWins: 6, subWins: 5, ovr: 77, pot: 77, popularity: 60, style: 'wrestler', formerBellator: true },
  { name: 'Karl Moore', divisionId: 'light-heavyweight', country: 'Ireland', countryCode: 'IE', age: 34, wins: 12, losses: 3, koWins: 2, subWins: 5, ovr: 73, pot: 76, popularity: 46, style: 'grappler', formerBellator: true },
  { name: 'Simeon Powell', nickname: 'Smooth', divisionId: 'light-heavyweight', country: 'England', countryCode: 'GB', age: 27, wins: 11, losses: 1, koWins: 5, subWins: 4, ovr: 72, pot: 82, popularity: 48, style: 'all-around' },
  { name: 'Alex Polizzi', divisionId: 'light-heavyweight', country: 'United States', countryCode: 'US', age: 34, wins: 11, losses: 4, koWins: 4, subWins: 2, ovr: 71, pot: 73, popularity: 38, style: 'wrestler', formerBellator: true },
  { name: 'Sullivan Cauley', divisionId: 'light-heavyweight', country: 'United States', countryCode: 'US', age: 29, wins: 7, losses: 1, koWins: 5, subWins: 1, ovr: 71, pot: 80, popularity: 42, style: 'wrestler', formerBellator: true },
  { name: 'Luke Trainer', nickname: 'The Gent', divisionId: 'light-heavyweight', country: 'England', countryCode: 'GB', age: 30, wins: 9, losses: 1, koWins: 3, subWins: 5, ovr: 71, pot: 79, popularity: 44, style: 'grappler', formerBellator: true },

  // Middleweight
  { name: 'Johnny Eblen', nickname: 'Pressure', divisionId: 'middleweight', country: 'United States', countryCode: 'US', age: 34, wins: 16, losses: 0, koWins: 6, subWins: 1, ovr: 85, pot: 86, popularity: 70, isChampion: true, style: 'wrestler', formerBellator: true },
  { name: 'Fabian Edwards', nickname: 'The Assassin', divisionId: 'middleweight', country: 'England', countryCode: 'GB', age: 33, wins: 14, losses: 4, koWins: 5, subWins: 3, ovr: 80, pot: 82, popularity: 64, style: 'striker', formerBellator: true },
  { name: 'Costello van Steenis', nickname: 'The Spaniard', divisionId: 'middleweight', country: 'Netherlands', countryCode: 'NL', age: 33, wins: 16, losses: 3, koWins: 5, subWins: 7, ovr: 79, pot: 81, popularity: 56, style: 'all-around', formerBellator: true },
  { name: 'Gegard Mousasi', nickname: 'The Dreamcatcher', divisionId: 'middleweight', country: 'Netherlands', countryCode: 'NL', age: 40, wins: 49, losses: 9, koWins: 28, subWins: 12, ovr: 78, pot: 78, popularity: 76, style: 'all-around', formerBellator: true },
  { name: 'Derek Brunson', divisionId: 'middleweight', country: 'United States', countryCode: 'US', age: 42, wins: 24, losses: 9, koWins: 12, subWins: 4, ovr: 74, pot: 74, popularity: 64, style: 'wrestler' },
  { name: 'Aaron Jeffery', divisionId: 'middleweight', country: 'Canada', countryCode: 'CA', age: 33, wins: 15, losses: 5, koWins: 8, subWins: 2, ovr: 75, pot: 78, popularity: 48, style: 'wrestler', formerBellator: true },
  { name: 'Dalton Rosta', nickname: 'Hercules', divisionId: 'middleweight', country: 'United States', countryCode: 'US', age: 30, wins: 10, losses: 1, koWins: 4, subWins: 0, ovr: 76, pot: 83, popularity: 52, style: 'wrestler', formerBellator: true },
  { name: 'Yoel Romero', nickname: 'Soldier of God', divisionId: 'middleweight', country: 'Cuba', countryCode: 'CU', age: 48, wins: 16, losses: 7, koWins: 13, subWins: 0, ovr: 74, pot: 74, popularity: 80, style: 'wrestler', formerBellator: true },
  { name: 'Mike Shipman', nickname: 'Sea Bass', divisionId: 'middleweight', country: 'England', countryCode: 'GB', age: 35, wins: 16, losses: 4, koWins: 8, subWins: 5, ovr: 73, pot: 74, popularity: 46, style: 'all-around', formerBellator: true },
  { name: 'Norbert Novenyi', nickname: 'Magic', divisionId: 'middleweight', country: 'Hungary', countryCode: 'HU', age: 26, wins: 8, losses: 0, koWins: 2, subWins: 4, ovr: 73, pot: 83, popularity: 46, style: 'all-around', formerBellator: true },

  // Welterweight
  { name: 'Shamil Musaev', nickname: 'The Silent Assassin', divisionId: 'welterweight', country: 'Russia', countryCode: 'RU', age: 32, wins: 20, losses: 0, koWins: 13, subWins: 2, ovr: 84, pot: 86, popularity: 66, isChampion: true, style: 'striker' },
  { name: 'Magomed Umalatov', nickname: 'Prince', divisionId: 'welterweight', country: 'Russia', countryCode: 'RU', age: 34, wins: 17, losses: 1, koWins: 11, subWins: 1, ovr: 81, pot: 82, popularity: 58, style: 'all-around' },
  { name: 'Jason Jackson', nickname: 'The Ass-Kicking Machine', divisionId: 'welterweight', country: 'Jamaica', countryCode: 'JM', age: 35, wins: 18, losses: 5, koWins: 5, subWins: 3, ovr: 81, pot: 82, popularity: 64, style: 'all-around', formerBellator: true },
  { name: 'Murad Ramazanov', divisionId: 'welterweight', country: 'Russia', countryCode: 'RU', age: 30, wins: 12, losses: 2, koWins: 4, subWins: 4, ovr: 79, pot: 83, popularity: 52, style: 'wrestler' },
  { name: 'Andrey Koreshkov', nickname: 'Spartan', divisionId: 'welterweight', country: 'Russia', countryCode: 'RU', age: 35, wins: 28, losses: 5, koWins: 14, subWins: 4, ovr: 78, pot: 78, popularity: 60, style: 'striker', formerBellator: true },
  { name: 'Logan Storley', nickname: 'Storm', divisionId: 'welterweight', country: 'United States', countryCode: 'US', age: 33, wins: 16, losses: 3, koWins: 9, subWins: 0, ovr: 78, pot: 80, popularity: 56, style: 'wrestler', formerBellator: true },
  { name: 'Cedric Doumbe', nickname: 'The Best', divisionId: 'welterweight', country: 'France', countryCode: 'FR', age: 33, wins: 6, losses: 1, koWins: 6, subWins: 0, ovr: 77, pot: 82, popularity: 82, style: 'striker' },
  { name: 'Abdoul Abdouraguimov', nickname: 'Lazy King', divisionId: 'welterweight', country: 'France', countryCode: 'FR', age: 30, wins: 19, losses: 1, koWins: 3, subWins: 12, ovr: 77, pot: 83, popularity: 66, style: 'grappler' },
  { name: 'Douglas Lima', nickname: 'The Phenom', divisionId: 'welterweight', country: 'Brazil', countryCode: 'BR', age: 38, wins: 33, losses: 11, koWins: 16, subWins: 10, ovr: 74, pot: 74, popularity: 68, style: 'striker', formerBellator: true },
  { name: 'Lorenz Larkin', nickname: 'The Monsoon', divisionId: 'welterweight', country: 'United States', countryCode: 'US', age: 39, wins: 27, losses: 8, koWins: 15, subWins: 0, ovr: 76, pot: 76, popularity: 60, style: 'striker', formerBellator: true },
  { name: 'Thad Jean', nickname: 'Silverback', divisionId: 'welterweight', country: 'United States', countryCode: 'US', age: 28, wins: 8, losses: 0, koWins: 5, subWins: 0, ovr: 74, pot: 84, popularity: 50, style: 'all-around' },
  { name: 'Neiman Gracie', divisionId: 'welterweight', country: 'Brazil', countryCode: 'BR', age: 37, wins: 13, losses: 5, koWins: 1, subWins: 9, ovr: 73, pot: 74, popularity: 54, style: 'grappler', formerBellator: true },
  { name: 'Laureano Staropoli', nickname: 'Pepi', divisionId: 'welterweight', country: 'Argentina', countryCode: 'AR', age: 33, wins: 13, losses: 6, koWins: 8, subWins: 0, ovr: 70, pot: 73, popularity: 42, style: 'striker' },
  { name: 'Mukhamed Berkhamov', divisionId: 'welterweight', country: 'Russia', countryCode: 'RU', age: 32, wins: 17, losses: 2, koWins: 2, subWins: 10, ovr: 75, pot: 78, popularity: 46, style: 'grappler', formerBellator: true },

  // Lightweight
  { name: 'Usman Nurmagomedov', divisionId: 'lightweight', country: 'Russia', countryCode: 'RU', age: 28, wins: 19, losses: 0, koWins: 8, subWins: 6, ovr: 86, pot: 92, popularity: 80, isChampion: true, style: 'all-around', formerBellator: true },
  { name: 'Paul Hughes', nickname: 'Big News', divisionId: 'lightweight', country: 'Ireland', countryCode: 'IE', age: 29, wins: 13, losses: 2, koWins: 6, subWins: 3, ovr: 82, pot: 89, popularity: 76, style: 'all-around', formerBellator: true },
  { name: 'AJ McKee', nickname: 'Mercenary', divisionId: 'lightweight', country: 'United States', countryCode: 'US', age: 31, wins: 22, losses: 2, koWins: 6, subWins: 7, ovr: 82, pot: 86, popularity: 76, style: 'all-around', formerBellator: true },
  { name: 'Gadzhi Rabadanov', divisionId: 'lightweight', country: 'Russia', countryCode: 'RU', age: 33, wins: 24, losses: 4, koWins: 8, subWins: 5, ovr: 81, pot: 82, popularity: 58, style: 'wrestler' },
  { name: 'Alexandr Shabliy', nickname: 'Peresvet', divisionId: 'lightweight', country: 'Russia', countryCode: 'RU', age: 33, wins: 24, losses: 4, koWins: 12, subWins: 7, ovr: 80, pot: 82, popularity: 58, style: 'all-around', formerBellator: true },
  { name: 'Brent Primus', divisionId: 'lightweight', country: 'United States', countryCode: 'US', age: 40, wins: 15, losses: 4, koWins: 2, subWins: 7, ovr: 75, pot: 75, popularity: 56, style: 'grappler', formerBellator: true },
  { name: 'Clay Collard', nickname: 'Cassius', divisionId: 'lightweight', country: 'United States', countryCode: 'US', age: 33, wins: 25, losses: 14, koWins: 12, subWins: 3, ovr: 74, pot: 75, popularity: 62, style: 'striker' },
  { name: 'Patricky Pitbull', divisionId: 'lightweight', country: 'Brazil', countryCode: 'BR', age: 40, wins: 25, losses: 14, koWins: 17, subWins: 1, ovr: 73, pot: 73, popularity: 66, style: 'striker', formerBellator: true },
  { name: 'Archie Colgan', nickname: 'King', divisionId: 'lightweight', country: 'United States', countryCode: 'US', age: 30, wins: 11, losses: 0, koWins: 5, subWins: 1, ovr: 76, pot: 84, popularity: 52, style: 'wrestler', formerBellator: true },
  { name: 'Alfie Davis', nickname: 'The Axe Man', divisionId: 'lightweight', country: 'England', countryCode: 'GB', age: 34, wins: 17, losses: 4, koWins: 5, subWins: 3, ovr: 74, pot: 76, popularity: 48, style: 'striker', formerBellator: true },
  { name: 'Mansour Barnaoui', nickname: 'The Afro-Samurai', divisionId: 'lightweight', country: 'France', countryCode: 'FR', age: 33, wins: 22, losses: 6, koWins: 7, subWins: 13, ovr: 77, pot: 79, popularity: 58, style: 'grappler', formerBellator: true },
  { name: 'Biaggio Ali Walsh', divisionId: 'lightweight', country: 'United States', countryCode: 'US', age: 27, wins: 2, losses: 0, koWins: 1, subWins: 0, ovr: 64, pot: 78, popularity: 66, style: 'striker' },
  { name: 'Jakub Kaszuba', nickname: 'The Auditor', divisionId: 'lightweight', country: 'Poland', countryCode: 'PL', age: 31, wins: 14, losses: 0, koWins: 4, subWins: 5, ovr: 73, pot: 80, popularity: 48, style: 'all-around' },
  { name: 'Olivier Aubin-Mercier', nickname: 'The Canadian Gangster', divisionId: 'lightweight', country: 'Canada', countryCode: 'CA', age: 37, wins: 21, losses: 5, koWins: 4, subWins: 8, ovr: 79, pot: 79, popularity: 66, style: 'grappler' },

  // Featherweight
  { name: 'Timur Khizriev', nickname: 'Imam', divisionId: 'featherweight', country: 'Russia', countryCode: 'RU', age: 30, wins: 18, losses: 0, koWins: 3, subWins: 1, ovr: 83, pot: 86, popularity: 60, isChampion: true, style: 'wrestler', formerBellator: true },
  { name: 'Brendan Loughnane', divisionId: 'featherweight', country: 'England', countryCode: 'GB', age: 36, wins: 30, losses: 6, koWins: 17, subWins: 1, ovr: 80, pot: 80, popularity: 68, style: 'striker' },
  { name: 'Jesus Pinedo', nickname: 'El Mudo', divisionId: 'featherweight', country: 'Peru', countryCode: 'PE', age: 30, wins: 23, losses: 6, koWins: 14, subWins: 4, ovr: 79, pot: 83, popularity: 60, style: 'striker' },
  { name: 'Gabriel Braga', divisionId: 'featherweight', country: 'Brazil', countryCode: 'BR', age: 28, wins: 15, losses: 2, koWins: 6, subWins: 0, ovr: 77, pot: 83, popularity: 54, style: 'striker' },
  { name: 'Movlid Khaybulaev', nickname: 'Killer', divisionId: 'featherweight', country: 'Russia', countryCode: 'RU', age: 35, wins: 21, losses: 0, koWins: 6, subWins: 3, ovr: 80, pot: 81, popularity: 56, style: 'wrestler' },
  { name: 'Jeremy Kennedy', nickname: 'JBC', divisionId: 'featherweight', country: 'Canada', countryCode: 'CA', age: 33, wins: 19, losses: 5, koWins: 7, subWins: 2, ovr: 77, pot: 78, popularity: 54, style: 'wrestler', formerBellator: true },
  { name: 'Adam Borics', nickname: 'The Kid', divisionId: 'featherweight', country: 'Hungary', countryCode: 'HU', age: 33, wins: 19, losses: 3, koWins: 4, subWins: 6, ovr: 77, pot: 80, popularity: 56, style: 'striker', formerBellator: true },
  { name: 'Mads Burnell', divisionId: 'featherweight', country: 'Denmark', countryCode: 'DK', age: 32, wins: 20, losses: 6, koWins: 1, subWins: 9, ovr: 76, pot: 78, popularity: 54, style: 'grappler', formerBellator: true },
  { name: 'Bubba Jenkins', nickname: 'Bad Man', divisionId: 'featherweight', country: 'United States', countryCode: 'US', age: 38, wins: 21, losses: 9, koWins: 6, subWins: 4, ovr: 72, pot: 72, popularity: 52, style: 'wrestler' },
  { name: 'Piotr Niedzielski', nickname: 'Niedziela', divisionId: 'featherweight', country: 'Poland', countryCode: 'PL', age: 35, wins: 17, losses: 7, koWins: 7, subWins: 6, ovr: 70, pot: 72, popularity: 42, style: 'all-around', formerBellator: true },

  // Bantamweight
  { name: 'Patchy Mix', nickname: 'No Love', divisionId: 'bantamweight', country: 'United States', countryCode: 'US', age: 32, wins: 20, losses: 1, koWins: 2, subWins: 13, ovr: 85, pot: 88, popularity: 72, isChampion: true, style: 'grappler', formerBellator: true },
  { name: 'Magomed Magomedov', nickname: 'Tiger', divisionId: 'bantamweight', country: 'Russia', countryCode: 'RU', age: 34, wins: 20, losses: 4, koWins: 4, subWins: 9, ovr: 81, pot: 82, popularity: 60, style: 'all-around', formerBellator: true },
  { name: 'Raufeon Stots', nickname: 'Supa', divisionId: 'bantamweight', country: 'United States', countryCode: 'US', age: 37, wins: 21, losses: 2, koWins: 4, subWins: 5, ovr: 80, pot: 80, popularity: 60, style: 'wrestler', formerBellator: true },
  { name: 'Sergio Pettis', nickname: 'The Phenom', divisionId: 'bantamweight', country: 'United States', countryCode: 'US', age: 32, wins: 23, losses: 7, koWins: 4, subWins: 4, ovr: 79, pot: 80, popularity: 68, style: 'striker', formerBellator: true },
  { name: 'Danny Sabatello', nickname: 'The Italian Gangster', divisionId: 'bantamweight', country: 'United States', countryCode: 'US', age: 33, wins: 15, losses: 4, koWins: 3, subWins: 5, ovr: 75, pot: 78, popularity: 54, style: 'wrestler', formerBellator: true },
  { name: 'Juan Archuleta', nickname: 'The Spaniard', divisionId: 'bantamweight', country: 'United States', countryCode: 'US', age: 38, wins: 29, losses: 6, koWins: 11, subWins: 1, ovr: 74, pot: 74, popularity: 56, style: 'wrestler', formerBellator: true },
  { name: 'Leandro Higo', nickname: 'Pitbull', divisionId: 'bantamweight', country: 'Brazil', countryCode: 'BR', age: 37, wins: 23, losses: 6, koWins: 3, subWins: 12, ovr: 74, pot: 75, popularity: 48, style: 'grappler', formerBellator: true },
  { name: 'Khurshed Kakhorov', divisionId: 'bantamweight', country: 'Tajikistan', countryCode: 'TJ', age: 34, wins: 13, losses: 1, koWins: 8, subWins: 2, ovr: 74, pot: 78, popularity: 46, style: 'striker' },
  { name: 'Sarvadzhon Khamidov', divisionId: 'bantamweight', country: 'Tajikistan', countryCode: 'TJ', age: 29, wins: 16, losses: 0, koWins: 3, subWins: 3, ovr: 75, pot: 82, popularity: 46, style: 'wrestler', formerBellator: true },
  { name: 'Ciaran Clarke', divisionId: 'bantamweight', country: 'Ireland', countryCode: 'IE', age: 30, wins: 10, losses: 0, koWins: 1, subWins: 6, ovr: 71, pot: 79, popularity: 48, style: 'grappler', formerBellator: true },
  { name: 'Frans Mlambo', nickname: 'The Black Mamba', divisionId: 'bantamweight', country: 'Ireland', countryCode: 'IE', age: 35, wins: 15, losses: 6, koWins: 6, subWins: 5, ovr: 70, pot: 73, popularity: 44, style: 'striker' },
  { name: 'Marcirley Alves', nickname: 'Durin', divisionId: 'bantamweight', country: 'Brazil', countryCode: 'BR', age: 26, wins: 13, losses: 4, koWins: 8, subWins: 0, ovr: 72, pot: 81, popularity: 42, style: 'striker', formerBellator: true },

  // Women's Flyweight
  { name: 'Dakota Ditcheva', nickname: 'Dangerous', divisionId: 'womens-flyweight', country: 'England', countryCode: 'GB', age: 27, wins: 14, losses: 0, koWins: 12, subWins: 1, ovr: 84, pot: 92, popularity: 80, isChampion: true, style: 'striker' },
  { name: 'Taila Santos', divisionId: 'womens-flyweight', country: 'Brazil', countryCode: 'BR', age: 33, wins: 22, losses: 4, koWins: 10, subWins: 4, ovr: 80, pot: 82, popularity: 64, style: 'all-around' },
  { name: 'Liz Carmouche', nickname: 'Girl-Rilla', divisionId: 'womens-flyweight', country: 'United States', countryCode: 'US', age: 42, wins: 22, losses: 8, koWins: 9, subWins: 6, ovr: 77, pot: 77, popularity: 60, style: 'wrestler', formerBellator: true },
  { name: 'Kana Watanabe', divisionId: 'womens-flyweight', country: 'Japan', countryCode: 'JP', age: 37, wins: 13, losses: 3, koWins: 4, subWins: 4, ovr: 75, pot: 76, popularity: 54, style: 'grappler', formerBellator: true },
  { name: 'Juliana Velasquez', divisionId: 'womens-flyweight', country: 'Brazil', countryCode: 'BR', age: 39, wins: 13, losses: 3, koWins: 4, subWins: 2, ovr: 74, pot: 74, popularity: 52, style: 'all-around', formerBellator: true },
  { name: 'Ilara Joanne', nickname: 'Arya Stark', divisionId: 'womens-flyweight', country: 'Brazil', countryCode: 'BR', age: 32, wins: 12, losses: 9, koWins: 3, subWins: 3, ovr: 68, pot: 72, popularity: 42, style: 'all-around', formerBellator: true },
  { name: 'Denise Kielholtz', nickname: 'Miss Dynamite', divisionId: 'womens-flyweight', country: 'Netherlands', countryCode: 'NL', age: 37, wins: 8, losses: 5, koWins: 3, subWins: 3, ovr: 70, pot: 71, popularity: 50, style: 'striker', formerBellator: true },
  { name: 'Sumiko Inaba', nickname: 'Lady Samurai', divisionId: 'womens-flyweight', country: 'United States', countryCode: 'US', age: 35, wins: 8, losses: 1, koWins: 4, subWins: 0, ovr: 71, pot: 75, popularity: 46, style: 'striker', formerBellator: true },
  { name: 'Elora Dana', divisionId: 'womens-flyweight', country: 'Brazil', countryCode: 'BR', age: 27, wins: 8, losses: 0, koWins: 0, subWins: 5, ovr: 70, pot: 80, popularity: 42, style: 'grappler' },
  { name: 'Chelsea Hackett', nickname: 'Hammer', divisionId: 'womens-flyweight', country: 'Australia', countryCode: 'AU', age: 27, wins: 4, losses: 3, koWins: 1, subWins: 1, ovr: 63, pot: 73, popularity: 40, style: 'striker' },

  // Women's Bantamweight (Featherweight/Bantamweight stars placed in active women's division)
  { name: 'Cris Cyborg', divisionId: 'womens-bantamweight', country: 'Brazil', countryCode: 'BR', age: 40, wins: 28, losses: 2, koWins: 21, subWins: 1, ovr: 84, pot: 84, popularity: 86, isChampion: true, style: 'striker', formerBellator: true },
  { name: 'Larissa Pacheco', divisionId: 'womens-bantamweight', country: 'Brazil', countryCode: 'BR', age: 31, wins: 23, losses: 5, koWins: 11, subWins: 8, ovr: 82, pot: 84, popularity: 66, style: 'all-around' },
  { name: 'Sara McMann', divisionId: 'womens-bantamweight', country: 'United States', countryCode: 'US', age: 45, wins: 14, losses: 7, koWins: 1, subWins: 5, ovr: 72, pot: 72, popularity: 54, style: 'wrestler', formerBellator: true },
  { name: 'Arlene Blencowe', nickname: 'Angerfist', divisionId: 'womens-bantamweight', country: 'Australia', countryCode: 'AU', age: 43, wins: 16, losses: 10, koWins: 8, subWins: 2, ovr: 71, pot: 71, popularity: 50, style: 'striker', formerBellator: true },
  { name: 'Leah McCourt', nickname: 'The Curse', divisionId: 'womens-bantamweight', country: 'Ireland', countryCode: 'IE', age: 33, wins: 8, losses: 4, koWins: 2, subWins: 3, ovr: 71, pot: 75, popularity: 52, style: 'grappler', formerBellator: true },
  { name: 'Aspen Ladd', divisionId: 'womens-bantamweight', country: 'United States', countryCode: 'US', age: 31, wins: 12, losses: 5, koWins: 6, subWins: 3, ovr: 72, pot: 76, popularity: 54, style: 'grappler' },
  { name: 'Sinead Kavanagh', nickname: 'KO', divisionId: 'womens-bantamweight', country: 'Ireland', countryCode: 'IE', age: 40, wins: 9, losses: 7, koWins: 4, subWins: 0, ovr: 68, pot: 68, popularity: 48, style: 'striker', formerBellator: true },
  { name: 'Julia Budd', nickname: 'The Jewel', divisionId: 'womens-bantamweight', country: 'Canada', countryCode: 'CA', age: 42, wins: 17, losses: 7, koWins: 6, subWins: 1, ovr: 70, pot: 70, popularity: 50, style: 'striker', formerBellator: true },
  { name: 'Marina Mokhnatkina', divisionId: 'womens-bantamweight', country: 'Russia', countryCode: 'RU', age: 38, wins: 11, losses: 4, koWins: 0, subWins: 6, ovr: 72, pot: 73, popularity: 46, style: 'grappler' },
  { name: 'Shanna Young', nickname: 'The Shanimal', divisionId: 'womens-bantamweight', country: 'United States', countryCode: 'US', age: 35, wins: 9, losses: 6, koWins: 2, subWins: 3, ovr: 66, pot: 70, popularity: 40, style: 'all-around' },
];

export const PFL_ACTIVE_DIVISIONS: DivisionId[] = [
  'heavyweight',
  'light-heavyweight',
  'middleweight',
  'welterweight',
  'lightweight',
  'featherweight',
  'bantamweight',
  'womens-flyweight',
  'womens-bantamweight',
];
