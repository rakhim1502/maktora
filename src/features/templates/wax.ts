import { WAX_COLORS } from '@/components/envelope/tokens';
import type { TemplateTheme } from './catalog';

/** Wax choices offered on a template (A4 "Mum"). Shared by server and client. */
export type WaxKey = keyof typeof WAX_COLORS;
export const WAX_KEYS = Object.keys(WAX_COLORS) as WaxKey[];

/** The template's own wax if it is one of the offered colours, else burgundy. */
export function defaultWaxFor(theme: TemplateTheme): WaxKey {
  const match = WAX_KEYS.find((key) => WAX_COLORS[key].toLowerCase() === theme.seal.toLowerCase());
  return match ?? 'burgundy';
}
