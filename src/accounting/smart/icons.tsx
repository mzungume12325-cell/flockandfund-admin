import React from "react";

// The Smart field marks from Figma (Smart / Field 140:110: Read mark, Icon / Alert, Icon / Check), drawn in
// the text colour so they follow light and dark mode.

const Svg: React.FC<{ size?: number; children: React.ReactNode }> = ({ size = 14, children }) => (
  <svg width={size} height={size} viewBox="0 0 14 14" fill="none" aria-hidden="true" focusable="false" style={{ flex: "none" }}>
    <g stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">{children}</g>
  </svg>
);

export const Sparkle: React.FC<{ size?: number }> = ({ size }) => (
  <Svg size={size}>
    <path d="M7 1.75L8.10833 5.01667L11.375 6.125L8.10833 7.23333L7 10.5L5.89167 7.23333L2.625 6.125L5.89167 5.01667L7 1.75Z" />
    <path d="M11.0833 1.75V4.08333M12.25 2.91667H9.91667" />
  </Svg>
);

export const Alert: React.FC<{ size?: number }> = ({ size }) => (
  <Svg size={size}><path d="M7 5.83333V8.16667M7 9.91667V9.9225M7 2.33333L1.63333 11.375H12.3667L7 2.33333Z" /></Svg>
);

export const Tick: React.FC<{ size?: number }> = ({ size }) => (
  <Svg size={size}><path d="M2.91667 7.29167L5.54167 9.91667L11.0833 4.375" /></Svg>
);
