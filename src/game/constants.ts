import type { BonusType, Difficulty } from './types';

export const BOARD_SIZE = 15;
export const RACK_SIZE = 7;
export const BINGO_BONUS = 50;
export const MAX_SCORELESS_TURNS = 6;
export const MIN_BAG_TO_EXCHANGE = 7;
export const CENTER_POS = 7;

export const LETTER_DISTRIBUTION: Record<string, { count: number; value: number }> = {
  A: { count: 9, value: 1 },
  B: { count: 2, value: 3 },
  C: { count: 2, value: 3 },
  D: { count: 4, value: 2 },
  E: { count: 12, value: 1 },
  F: { count: 2, value: 4 },
  G: { count: 3, value: 2 },
  H: { count: 2, value: 4 },
  I: { count: 9, value: 1 },
  J: { count: 1, value: 8 },
  K: { count: 1, value: 5 },
  L: { count: 4, value: 1 },
  M: { count: 2, value: 3 },
  N: { count: 6, value: 1 },
  O: { count: 8, value: 1 },
  P: { count: 2, value: 3 },
  Q: { count: 1, value: 10 },
  R: { count: 6, value: 1 },
  S: { count: 4, value: 1 },
  T: { count: 6, value: 1 },
  U: { count: 4, value: 1 },
  V: { count: 2, value: 4 },
  W: { count: 2, value: 4 },
  X: { count: 1, value: 8 },
  Y: { count: 2, value: 4 },
  Z: { count: 1, value: 10 },
  '': { count: 2, value: 0 }, // Blanks
};

const BONUS_MAP_TEMPLATE: string[] = [
  'TW .. .. DL .. .. .. TW .. .. .. DL .. .. TW',
  '.. DW .. .. .. TL .. .. .. TL .. .. .. DW ..',
  '.. .. DW .. .. .. DL .. DL .. .. .. DW .. ..',
  'DL .. .. DW .. .. .. DL .. .. .. DW .. .. DL',
  '.. .. .. .. DW .. .. .. .. .. DW .. .. .. ..',
  '.. TL .. .. .. TL .. .. .. TL .. .. .. TL ..',
  '.. .. DL .. .. .. DL .. DL .. .. .. DL .. ..',
  'TW .. .. DL .. .. .. ST .. .. .. DL .. .. TW',
  '.. .. DL .. .. .. DL .. DL .. .. .. DL .. ..',
  '.. TL .. .. .. TL .. .. .. TL .. .. .. TL ..',
  '.. .. .. .. DW .. .. .. .. .. DW .. .. .. ..',
  'DL .. .. DW .. .. .. DL .. .. .. DW .. .. DL',
  '.. .. DW .. .. .. DL .. DL .. .. .. DW .. ..',
  '.. DW .. .. .. TL .. .. .. TL .. .. .. DW ..',
  'TW .. .. DL .. .. .. TW .. .. .. DL .. .. TW',
];

export const BOARD_BONUSES: BonusType[][] = BONUS_MAP_TEMPLATE.map((rowStr) =>
  rowStr.split(' ').map((token): BonusType => {
    switch (token) {
      case 'TW':
        return 'TW';
      case 'DW':
        return 'DW';
      case 'TL':
        return 'TL';
      case 'DL':
        return 'DL';
      case 'ST':
        return 'CENTER';
      default:
        return null;
    }
  })
);

export const DIFFICULTY_META: Record<
  Difficulty,
  {
    label: string;
    aiName: string;
    subtitle: string;
    description: string;
  }
> = {
  easy: {
    label: 'Easy',
    aiName: 'Pip',
    subtitle: 'Relaxed pace',
    description: 'Sticks to shorter, everyday words and occasionally misses bonus squares.',
  },
  medium: {
    label: 'Medium',
    aiName: 'Wren',
    subtitle: 'Balanced club play',
    description: 'Finds solid mid-scoring plays with realistic human variation.',
  },
  hard: {
    label: 'Hard',
    aiName: 'Rowan',
    subtitle: 'Sharp & tactical',
    description: 'Spots high-value overlaps and multipliers while still keeping it fair.',
  },
  expert: {
    label: 'Expert',
    aiName: 'Alder',
    subtitle: 'Strong leave & defense',
    description: 'Weighs raw score, tile leave balance, and board safety using only its rack.',
  },
};

export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
