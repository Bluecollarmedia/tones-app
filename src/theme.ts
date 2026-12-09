/** Design tokens ("Dark Studio"). Values are React Native points. */
export const T = {
  bg: '#080A10',
  surface: '#111621',
  elevated: '#171F2D',
  border: '#202A39',
  text: '#F4F6FA',
  muted: '#8792A4',
  red: '#FF3B52',
  blue: '#3478FF',
  violet: '#9662FF',
  violetDeep: '#4A3A8C',
  amber: '#FFB547',
};

/** One accent per library: Sirens red, Dispatch amber, Custom Tones violet. */
export const ACCENT = {
  regular: T.red,
  dispatcher: T.amber,
  custom: T.violet,
};

export const R = { tile: 15, player: 20, dock: 22, row: 14, control: 12 };
export const INSET = 18;
