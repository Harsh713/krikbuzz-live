'use client';

/**
 * Hairline UI-inspired rolling numeric readout.
 * Uses CSS transform transitions on tabular digits and respects prefers-reduced-motion.
 */
export function RollingNumber({
  value,
  className = '',
}: {
  value: number | string;
  className?: string;
}) {
  const text = String(value);

  return (
    <span className={`inline-flex items-baseline tabular-nums ${className}`} aria-label={text}>
      {text.split('').map((char, idx) => {
        if (!/\d/.test(char)) {
          return (
            <span key={`sep-${idx}`} aria-hidden="true">
              {char}
            </span>
          );
        }
        const digit = Number(char);
        return (
          <span
            key={`d-${text.length - idx}`}
            aria-hidden="true"
            className="relative inline-block h-[1em] overflow-hidden leading-[1em]"
          >
            <span
              className="flex flex-col transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{ transform: `translateY(-${digit * 10}%)` }}
            >
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <span key={n} className="block h-[1em] leading-[1em]">
                  {n}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
