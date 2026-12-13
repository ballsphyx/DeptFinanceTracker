import { useColorScheme } from 'react-native';

const light = {
  bg: '#F6F7F5',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF1EE',
  border: '#E2E6E2',
  text: '#15201B',
  textSecondary: '#5D6B64',
  muted: '#8A968F',
  accent: '#1F7A5A',
  accentSoft: '#E3F1EC',
  onAccent: '#FFFFFF',
  danger: '#C2412D',
  dangerSoft: '#FBEAE6',
  warning: '#9A5F05',
  warningSoft: '#FBF1DD',
  success: '#2E7A3A',
  successSoft: '#E5F2E5',
  overlay: 'rgba(10,20,15,0.45)',
};

export type Colors = typeof light;

const dark: Colors = {
  bg: '#111413',
  surface: '#1A1E1C',
  surfaceAlt: '#232927',
  border: '#2C3330',
  text: '#E8EDEA',
  textSecondary: '#A3B0A9',
  muted: '#75827B',
  accent: '#4CC195',
  accentSoft: '#183229',
  onAccent: '#0B1A14',
  danger: '#F07A66',
  dangerSoft: '#3A1F1A',
  warning: '#E9B25A',
  warningSoft: '#352914',
  success: '#7BC67E',
  successSoft: '#1C2E1D',
  overlay: 'rgba(0,0,0,0.6)',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };
export const font = {
  caption: 12,
  small: 13,
  body: 15,
  bodyLg: 16,
  h3: 17,
  h2: 20,
  h1: 26,
  stat: 22,
};

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

export function useIsDark(): boolean {
  return useColorScheme() === 'dark';
}
