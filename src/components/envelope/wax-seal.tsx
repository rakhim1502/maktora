import { useId } from 'react';
import { cn } from '@/lib/utils/cn';
import { normalizeMonogram, waxTones } from './colors';
import { DEFAULT_MONOGRAM, WAX_COLORS } from './tokens';

export interface WaxSealProps {
  /** Wax colour (hex). Defaults to deep burgundy. */
  color?: string;
  /** One or two characters pressed into the wax. Defaults to "M". */
  monogram?: string;
  /**
   * Accessible name. Omit when the seal is decorative or its meaning is
   * conveyed by surrounding text or a wrapping button (the design's default).
   */
  label?: string;
  className?: string;
}

/**
 * Wax seal — SVG port of design-reference/WaxSeal.dc.html.
 *
 * Square, fluid (fills its container's width). Uses no client JS, so it can
 * render in Server Components; interactive behaviour (press-and-hold to break)
 * lives in the recipient ceremony, which wraps this component.
 */
export function WaxSeal({
  color = WAX_COLORS.burgundy,
  monogram = DEFAULT_MONOGRAM,
  label,
  className,
}: WaxSealProps) {
  const tones = waxTones(color);
  const mono = normalizeMonogram(monogram, DEFAULT_MONOGRAM);
  // Unique per instance so many seals can share a page.
  const gradientId = `wax-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <div className={cn('aspect-square w-full', className)} data-component="wax-seal">
      <svg
        viewBox="0 0 200 200"
        width="100%"
        height="100%"
        className="block overflow-visible"
        {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      >
        <defs>
          <radialGradient id={gradientId} cx="38%" cy="32%" r="75%">
            <stop offset="0%" stopColor={tones.light} />
            <stop offset="55%" stopColor={tones.base} />
            <stop offset="100%" stopColor={tones.dark} />
          </radialGradient>
        </defs>
        {/* Cast shadow under the irregular wax edge */}
        <path
          d="M184.9,89.9 Q187.6,102.0 187.5,114.8 Q187.3,127.6 181.1,138.9 Q174.9,150.2 167.5,160.7 Q160.0,171.3 149.1,178.4 Q138.2,185.6 125.7,189.7 Q113.2,193.8 100.5,190.0 Q87.9,186.3 74.4,187.0 Q60.9,187.7 51.7,178.0 Q42.5,168.4 34.4,158.9 Q26.3,149.3 17.1,139.2 Q7.9,129.0 8.9,115.5 Q9.8,102.0 9.7,88.7 Z"
          fill="#000000"
          fillOpacity={0.18}
        />
        {/* Wax body */}
        <path
          d="M184.9,87.9 Q187.6,100.0 187.5,112.8 Q187.3,125.6 181.1,136.9 Q174.9,148.2 167.5,158.7 Q160.0,169.3 149.1,176.4 Q138.2,183.6 125.7,187.7 Q113.2,191.8 100.5,188.0 Q87.9,184.3 74.4,185.0 Q60.9,185.7 51.7,176.0 Q42.5,166.4 34.4,156.9 Q26.3,147.3 17.1,137.2 Q7.9,127.0 8.9,113.5 Q9.8,100.0 9.7,86.7 Q9.6,73.5 13.9,60.4 Q18.2,47.4 29.0,38.9 Q39.7,30.4 51.9,25.8 Q64.0,21.2 75.5,15.1 Q86.9,9.0 100.2,7.7 Q113.5,6.4 127.0,8.7 Q140.6,11.1 150.8,20.3 Q161.0,29.6 169.4,39.8 Q177.7,50.1 180.0,63.0 Q182.2,75.9 184.9,87.9 Z"
          fill={`url(#${gradientId})`}
        />
        {/* Pressed die */}
        <circle cx="100" cy="98" r="62" fill={tones.dark} fillOpacity={0.35} />
        <circle
          cx="100"
          cy="98"
          r="62"
          fill="none"
          stroke={tones.light}
          strokeOpacity={0.55}
          strokeWidth={2.5}
        />
        <circle
          cx="100"
          cy="98"
          r="54"
          fill="none"
          stroke={tones.dark}
          strokeOpacity={0.7}
          strokeWidth={1.5}
        />
        {/* Monogram: shadow, then raised face */}
        <text
          x="101.5"
          y="124.5"
          textAnchor="middle"
          fontFamily="var(--font-cormorant), Garamond, serif"
          fontStyle="italic"
          fontWeight={500}
          fontSize={82}
          fill={tones.dark}
        >
          {mono}
        </text>
        <text
          x="100"
          y="122"
          textAnchor="middle"
          fontFamily="var(--font-cormorant), Garamond, serif"
          fontStyle="italic"
          fontWeight={500}
          fontSize={82}
          fill={tones.hi}
        >
          {mono}
        </text>
        {/* Specular glint */}
        <ellipse
          cx="68"
          cy="52"
          rx="20"
          ry="9"
          fill="#FFFFFF"
          fillOpacity={0.16}
          transform="rotate(-28 68 52)"
        />
      </svg>
    </div>
  );
}
