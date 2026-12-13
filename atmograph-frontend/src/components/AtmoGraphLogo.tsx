import React from 'react';

interface AtmoGraphLogoProps {
  className?: string;
}

/**
 * Architectural AtmoGraph emblem inspired by stark monochrome supply-chain topology:
 * sharp square containment badge with knowledge-graph nodes and ripple epicenter.
 */
export const AtmoGraphLogo: React.FC<AtmoGraphLogoProps> = ({ className = 'h-9 w-9' }) => {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Inverted architectural square container */}
      <rect
        x="1.5"
        y="1.5"
        width="37"
        height="37"
        fill="currentColor"
      />

      {/* Inner structural ripple ring */}
      <rect
        x="7.5"
        y="7.5"
        width="25"
        height="25"
        stroke="var(--background)"
        strokeOpacity="0.28"
        strokeWidth="1.2"
        strokeDasharray="3 2.5"
      />

      {/* Supply-chain graph edges */}
      <path
        d="M20 20 L11 11.5 M20 20 L29 12 M20 20 L28.5 28.5 M20 20 L11.5 28 M11 11.5 L29 12"
        stroke="var(--background)"
        strokeOpacity="0.88"
        strokeWidth="1.5"
      />

      {/* Network nodes */}
      <rect x="8.8" y="9.3" width="4.4" height="4.4" fill="var(--background)" />
      <rect x="26.8" y="9.8" width="4.4" height="4.4" fill="var(--background)" />
      <rect x="26.3" y="26.3" width="4.4" height="4.4" fill="var(--background)" />
      <rect x="9.3" y="25.8" width="4.2" height="4.2" fill="var(--background)" fillOpacity="0.82" />

      {/* Central disruption epicenter core */}
      <circle cx="20" cy="20" r="3.6" fill="#ef4444" stroke="var(--background)" strokeWidth="1.4" />
    </svg>
  );
};
