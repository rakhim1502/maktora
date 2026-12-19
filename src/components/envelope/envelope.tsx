import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils/cn';
import { isDarkPaper } from './colors';
import { DEFAULT_ENVELOPE_THEME, DEFAULT_MONOGRAM, LETTER_PAPER } from './tokens';
import { WaxSeal } from './wax-seal';

export interface EnvelopeProps {
  /** Envelope paper colour. */
  paper?: string;
  /** Inner liner colour (visible when the flap is open). */
  liner?: string;
  /** Wax colour. */
  sealColor?: string;
  /** Seal monogram, one or two characters. */
  monogram?: string;
  /** Handwritten addressee in the corner, e.g. "Leylaga". */
  addressee?: string;
  /** Closed (sealed) or open with the letter rising. */
  open?: boolean;
  /** Hide the wax seal (empty states, previews). */
  showSeal?: boolean;
  /** Overrides the default accessible name. Pass `null` to mark decorative. */
  label?: string | null;
  className?: string;
}

const STROKE = '#292522';

/**
 * Envelope — SVG port of design-reference/Envelope.dc.html.
 *
 * Fluid width; the closed state is 3:2, the open state 600:640 (the letter
 * rises above the body). Parts carry `data-part` hooks so the recipient
 * ceremony (Phase 5) can animate the flap and letter without re-implementing
 * the drawing.
 */
export function Envelope({
  paper = DEFAULT_ENVELOPE_THEME.paper,
  liner = DEFAULT_ENVELOPE_THEME.liner,
  sealColor = DEFAULT_ENVELOPE_THEME.seal,
  monogram = DEFAULT_MONOGRAM,
  addressee,
  open = false,
  showSeal = true,
  label,
  className,
}: EnvelopeProps) {
  const t = useTranslations('stationery');
  const name = addressee?.trim() ?? '';
  const scriptInk = isDarkPaper(paper) ? '#D9C29A' : '#642B3B';

  const defaultLabel = open
    ? t('envelopeOpen')
    : name
      ? t('envelopeSealedFor', { name })
      : t('envelopeSealed');
  const a11y =
    label === null
      ? { 'aria-hidden': true as const }
      : { role: 'img' as const, 'aria-label': label ?? defaultLabel };

  return (
    <div
      className={cn('[container-type:inline-size] relative w-full', className)}
      data-component="envelope"
      data-state={open ? 'open' : 'closed'}
    >
      {open ? (
        <div className="relative aspect-[600/640] w-full">
          <svg
            viewBox="0 -240 600 640"
            width="100%"
            height="100%"
            className="block overflow-visible"
            {...a11y}
          >
            <path
              data-part="flap"
              d="M0,0 L600,0 L300,-226 Z"
              fill={liner}
              stroke={STROKE}
              strokeOpacity={0.18}
            />
            <rect x="0" y="0" width="600" height="400" fill={paper} />
            <path d="M0,0 L600,0 L300,206 Z" fill={liner} fillOpacity={0.92} />
            <g data-part="letter">
              <rect
                x="48"
                y="-150"
                width="504"
                height="440"
                fill={LETTER_PAPER}
                stroke={STROKE}
                strokeOpacity={0.12}
              />
              <rect x="96" y="-104" width="150" height="10" fill={STROKE} fillOpacity={0.55} />
              <rect x="96" y="-72" width="408" height="5" fill={STROKE} fillOpacity={0.18} />
              <rect x="96" y="-56" width="380" height="5" fill={STROKE} fillOpacity={0.18} />
              <rect x="96" y="-40" width="396" height="5" fill={STROKE} fillOpacity={0.18} />
              <rect x="96" y="-24" width="250" height="5" fill={STROKE} fillOpacity={0.18} />
              <rect x="96" y="0" width="400" height="5" fill={STROKE} fillOpacity={0.18} />
            </g>
            <path
              data-part="pocket"
              d="M0,0 L268,212 Q300,236 332,212 L600,0 L600,400 L0,400 Z"
              fill={paper}
              stroke={STROKE}
              strokeOpacity={0.14}
            />
            <path d="M0,400 L300,196 L600,400" fill="none" stroke={STROKE} strokeOpacity={0.1} />
            <rect
              x="0.5"
              y="0.5"
              width="599"
              height="399"
              fill="none"
              stroke={STROKE}
              strokeOpacity={0.16}
            />
          </svg>
        </div>
      ) : (
        <div className="relative aspect-[3/2] w-full">
          <svg viewBox="0 0 600 400" width="100%" height="100%" className="block" {...a11y}>
            <rect x="0" y="0" width="600" height="400" fill={paper} />
            <path d="M0,0 L0,400 L282,214 Z" fill="#000000" fillOpacity={0.045} />
            <path d="M600,0 L600,400 L318,214 Z" fill="#000000" fillOpacity={0.045} />
            <path
              d="M0,400 L300,190 L600,400 Z"
              fill="#FFFFFF"
              fillOpacity={0.05}
              stroke={STROKE}
              strokeOpacity={0.12}
              strokeWidth={1}
            />
            <path d="M0,4 L600,4 L320,246 Q300,262 280,246 Z" fill="#000000" fillOpacity={0.08} />
            <path
              data-part="flap"
              d="M0,0 L600,0 L318,236 Q300,250 282,236 Z"
              fill={paper}
              stroke={STROKE}
              strokeOpacity={0.14}
              strokeWidth={1}
            />
            <rect
              x="0.5"
              y="0.5"
              width="599"
              height="399"
              fill="none"
              stroke={STROKE}
              strokeOpacity={0.16}
            />
          </svg>
          {/* Paper grain over the drawing */}
          <div aria-hidden className="pointer-events-none absolute inset-0 grain opacity-85" />
          {showSeal ? (
            <div
              data-part="seal"
              className="absolute top-[59%] left-1/2 w-[19%] -translate-x-1/2 -translate-y-1/2 -rotate-[8deg]"
            >
              <WaxSeal color={sealColor} monogram={monogram} />
            </div>
          ) : null}
          {name ? (
            <span
              aria-hidden
              className="absolute right-[7%] bottom-[6%] font-script text-[6.4cqi] leading-none"
              style={{ color: scriptInk }}
            >
              {name}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
