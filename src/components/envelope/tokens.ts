/**
 * Stationery palettes from the design (Envelope/WaxSeal tweak options and the
 * template catalogue in Collection.dc.html). Templates store their own values
 * in `templates.theme_config`; these are the defaults and studio options.
 */
export const PAPER_COLORS = {
  ivory: '#F1EADF',
  linen: '#E7E0D5',
  rose: '#E8D6D0',
  night: '#2F2A27',
} as const;

export const LINER_COLORS = {
  burgundy: '#642B3B',
  gold: '#B49A70',
  ink: '#292522',
} as const;

export const WAX_COLORS = {
  burgundy: '#642B3B',
  garnet: '#7A2E40',
  gold: '#B49A70',
  ink: '#292522',
} as const;

export const DEFAULT_MONOGRAM = 'M';

export interface EnvelopeTheme {
  paper: string;
  liner: string;
  seal: string;
}

export const DEFAULT_ENVELOPE_THEME: EnvelopeTheme = {
  paper: PAPER_COLORS.ivory,
  liner: LINER_COLORS.burgundy,
  seal: WAX_COLORS.burgundy,
};

/** Letter paper inside every envelope. */
export const LETTER_PAPER = '#FBF8F2';
