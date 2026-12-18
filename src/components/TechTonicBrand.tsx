import type { Verdict } from '../types/judge.ts';
import { VERDICT_META } from '../types/judge.ts';
import { AlertTriangle, CheckCircle2, Clock, Cpu, ShieldAlert, XCircle } from 'lucide-react';

interface GearProps {
  className?: string;
  spinning?: boolean;
  variant?: 'white' | 'blue' | 'cyan';
}

/**
 * TECH TONIC signature stylized half-gear with hollowed-out "C" center.
 * Used in Navbar, Footer, Auth, Favicon, and spinning loading indicator while judging.
 */
export function TechTonicGearIcon({
  className = 'w-8 h-8',
  spinning = false,
  variant = 'white',
}: GearProps) {
  const fill =
    variant === 'white' ? '#FFFFFF' : variant === 'cyan' ? '#00BFFF' : '#0033DD';

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} ${spinning ? 'tt-gear-spin' : ''}`}
      aria-hidden="true"
    >
      {/* Half-gear outer teeth matching TECH TONIC club logo */}
      <path
        d="M39 7V15.5C29.9 15.5 22.5 22.9 22.5 32C22.5 41.1 29.9 48.5 39 48.5V57C35.8 57 32.8 56.4 30 55.3L26.8 60.2L20.8 56.7L23.4 51.3C20.9 49.5 18.8 47.3 17.1 44.7L11.7 47.3L8.2 41.3L13.1 38.1C12.2 36.2 11.7 34.2 11.5 32H6V25H11.8C12.2 22.9 12.9 20.9 13.8 19.1L8.9 15.9L12.4 9.9L17.8 12.5C19.6 10 21.8 7.9 24.4 6.2L21.8 0.8L27.8 -2.7L31 2.2C33.5 1.3 36.2 0.8 39 0.8V7Z"
        transform="translate(2, 3) scale(0.92)"
        fill={fill}
      />
      {/* Inner C arc */}
      <path
        d="M39 19.5C32.1 19.5 26.5 25.1 26.5 32C26.5 38.9 32.1 44.5 39 44.5V41.2C33.9 41.2 29.8 37.1 29.8 32C29.8 26.9 33.9 22.8 39 22.8V19.5Z"
        fill={fill}
      />
    </svg>
  );
}

interface LogoProps {
  variant?: 'white' | 'blue';
  compact?: boolean;
  onClick?: () => void;
}

export function TechTonicLogo({ variant = 'white', compact = false, onClick }: LogoProps) {
  const textColor = variant === 'white' ? 'text-white' : 'text-[#0033DD] dark:text-white';
  const subColor = variant === 'white' ? 'text-[#00BFFF]' : 'text-[#0066E6] dark:text-[#00BFFF]';

  const content = (
    <span className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <TechTonicGearIcon
        variant={variant}
        className={compact ? 'w-7 h-7 shrink-0' : 'w-9 h-9 shrink-0'}
      />
      <span className="flex flex-col leading-none text-left">
        <span
          className={`font-display font-extrabold tracking-tight ${
            compact ? 'text-[18px]' : 'text-[22px]'
          } ${textColor}`}
        >
          TechTonic
        </span>
        <span
          className={`font-display font-semibold text-[10px] tracking-[0.18em] uppercase mt-0.5 ${subColor}`}
        >
          Judge
        </span>
      </span>
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00BFFF] rounded-lg cursor-pointer"
        aria-label="TechTonic Judge Trang chủ"
      >
        {content}
      </button>
    );
  }
  return content;
}

/**
 * Flowing cyan SVG waves matching the official TECH TONIC club artwork.
 */
export function TechTonicWaves({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1440 520"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      className={`pointer-events-none select-none ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ttWaveGrad1" x1="0" y1="0" x2="1440" y2="520" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00BFFF" stopOpacity="0.48" />
          <stop offset="55%" stopColor="#00CFFF" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#00BFFF" stopOpacity="0.58" />
        </linearGradient>
        <linearGradient id="ttWaveGrad2" x1="1440" y1="0" x2="0" y2="520" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00D9FF" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#0066E6" stopOpacity="0.14" />
        </linearGradient>
      </defs>
      {/* Upper sweeping ribbon */}
      <path
        d="M-80 340 C 260 320, 680 280, 1020 150 C 1220 75, 1340 20, 1500 -40 L 1520 40 C 1340 120, 1180 205, 960 280 C 620 395, 220 420, -80 435 Z"
        fill="url(#ttWaveGrad1)"
      />
      {/* Lower gentle arc */}
      <path
        d="M-80 465 C 320 405, 820 410, 1220 485 C 1340 508, 1420 530, 1520 545 L 1520 580 L -80 580 Z"
        fill="url(#ttWaveGrad2)"
      />
    </svg>
  );
}

export function VerdictBadge({
  status,
  showFullName = false,
}: {
  status: Verdict;
  showFullName?: boolean;
}) {
  const meta = VERDICT_META[status];
  const isRunning = status === 'QUEUED' || status === 'RUNNING';

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-semibold whitespace-nowrap ${meta.bgClass} ${meta.textClass}`}
      title={meta.fullName}
    >
      {isRunning ? (
        <TechTonicGearIcon spinning variant="cyan" className="w-3.5 h-3.5" />
      ) : status === 'AC' ? (
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      ) : status === 'WA' ? (
        <XCircle className="w-3.5 h-3.5 shrink-0" />
      ) : status === 'TLE' ? (
        <Clock className="w-3.5 h-3.5 shrink-0" />
      ) : status === 'MLE' ? (
        <Cpu className="w-3.5 h-3.5 shrink-0" />
      ) : status === 'RE' ? (
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
      )}
      <span>{showFullName ? `${meta.label} — ${meta.fullName}` : meta.label}</span>
    </span>
  );
}
