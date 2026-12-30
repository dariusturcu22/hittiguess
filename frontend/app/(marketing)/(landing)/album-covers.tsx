import type { ReactNode } from "react";

const RAY_ANGLES = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
const PETAL_ANGLES = [0, 60, 120, 180, 240, 300];

function Cover({ background, children }: { background: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="album-cover" aria-hidden="true">
      <rect width="100" height="100" fill={background} />
      {children}
    </svg>
  );
}

// Invented covers. Real album art belongs to the artists and labels, so it cannot stand on a public page.
export const ROAD_TRIP_COVERS = [
  <Cover key="open-road" background="#f26b4e">
    <circle cx="50" cy="46" r="25" fill="#ffd27a" />
    <path d="M0 58 L24 42 L44 57 L68 38 L100 60 V100 H0Z" fill="#7a2f52" />
    <path d="M0 68 H100 V100 H0Z" fill="#3b1d3f" />
    <path d="M47 68 H53 L78 100 H22Z" fill="#171226" />
    <path d="M49.4 71 H50.6 L51 77 H49Z M48.8 81 H51.2 L51.8 89 H48.2Z M48 93 H52 L52.6 100 H47.4Z" fill="#ffd27a" />
  </Cover>,
  <Cover key="desert" background="#f4d9a8">
    <circle cx="74" cy="25" r="12" fill="#e2563b" />
    <path d="M0 76 Q30 62 58 74 T100 70 V100 H0Z" fill="#cf7f45" />
    <path d="M40 84 V28 M40 60 H24 V44 M40 52 H57 V37" fill="none" stroke="#2c6b57" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
  </Cover>,
  <Cover key="night-peaks" background="#1c2f5c">
    <circle cx="68" cy="26" r="12" fill="#f6f0d8" /><circle cx="73" cy="22" r="11" fill="#1c2f5c" />
    <path d="M16 20h2v2h-2z M34 34h2v2h-2z M44 14h2v2h-2z M86 46h2v2h-2z M20 48h2v2h-2z" fill="#f6f0d8" />
    <path d="M-6 100 L34 44 L74 100Z" fill="#5f86c9" /><path d="M34 44 L22 61 L31 57 L36 64 L42 55Z" fill="#f6f0d8" />
    <path d="M36 100 L72 56 L108 100Z" fill="#33508f" />
  </Cover>,
  <Cover key="palm" background="#ff9ebb">
    <circle cx="50" cy="50" r="32" fill="#ffe08a" />
    <path d="M18 60h64v3H18z M20 67h60v4H20z M26 75h48v5H26z" fill="#ff9ebb" />
    <path d="M52 100 Q56 68 48 42" fill="none" stroke="#1d3a4a" strokeWidth="5" />
    <path d="M48 42 Q30 28 18 42 Q34 36 48 42 Q32 40 26 58 Q38 44 48 42 Q50 22 34 18 Q46 28 48 42 Q62 22 78 34 Q62 32 48 42 Q66 40 74 58 Q60 44 48 42Z" fill="#1d3a4a" stroke="#1d3a4a" strokeWidth="2" strokeLinejoin="round" />
  </Cover>,
];

export const NINETIES_COVERS = [
  <Cover key="cassette" background="#19b5a5">
    <rect x="12" y="26" width="76" height="50" rx="6" fill="#20202e" />
    <rect x="19" y="33" width="62" height="26" rx="3" fill="#ffe66d" /><path d="M19 39h62v4H19z" fill="#ff5d73" />
    <circle cx="36" cy="51" r="6.5" fill="#20202e" /><circle cx="64" cy="51" r="6.5" fill="#20202e" />
    <circle cx="36" cy="51" r="2.5" fill="#f7f7f2" /><circle cx="64" cy="51" r="2.5" fill="#f7f7f2" />
    <path d="M30 76 L35 65 H65 L70 76Z" fill="#4a4a63" />
  </Cover>,
  <Cover key="shapes" background="#6a3fc4">
    <path d="M6 40 L38 8 L46 48Z" fill="#ffd93b" /><circle cx="70" cy="30" r="17" fill="none" stroke="#ff5fa8" strokeWidth="8" />
    <rect x="16" y="60" width="26" height="26" fill="#2fd6c3" transform="rotate(14 29 73)" />
    <path d="M50 78 l8 -9 l8 9 l8 -9 l8 9 l8 -9" fill="none" stroke="#fff" strokeWidth="5" strokeLinejoin="round" />
  </Cover>,
  <Cover key="boombox" background="#ffd447">
    <path d="M28 36 V22 H72 V36" fill="none" stroke="#20202e" strokeWidth="6" strokeLinejoin="round" />
    <rect x="8" y="34" width="84" height="46" rx="6" fill="#e8456b" /><rect x="38" y="41" width="24" height="12" rx="2" fill="#20202e" />
    <circle cx="26" cy="59" r="14" fill="#20202e" /><circle cx="74" cy="59" r="14" fill="#20202e" /><circle cx="26" cy="59" r="6" fill="#8f8fb0" /><circle cx="74" cy="59" r="6" fill="#8f8fb0" />
    <path d="M44 62h12v4H44z M44 69h12v4H44z" fill="#ffd447" />
  </Cover>,
  <Cover key="compact-disc" background="#ff6a3d">
    <circle cx="62" cy="58" r="38" fill="#cfd8ee" /><path d="M62 58 L98 46 A38 38 0 0 1 90 84Z" fill="#a8f0e0" /><path d="M62 58 L26 70 A38 38 0 0 1 34 32Z" fill="#f6b6e4" />
    <circle cx="62" cy="58" r="13" fill="#f3f5fb" /><circle cx="62" cy="58" r="6" fill="#ff6a3d" /><path d="M8 10h44v6H8z M8 20h26v4H8z" fill="#2a1220" />
  </Cover>,
];

export const WEDDING_COVERS = [
  <Cover key="heart" background="#c81e45">
    <path d="M50 82 C6 52 18 20 38 22 C46 23 50 32 50 34 C50 32 54 23 62 22 C82 20 94 52 50 82Z" fill="#ffd3dc" />
    <path d="M50 66 C28 50 33 34 42 35 C47 36 50 42 50 43 C50 42 53 36 58 35 C67 34 72 50 50 66Z" fill="#c81e45" />
  </Cover>,
  <Cover key="disco" background="#241a4d">
    {RAY_ANGLES.map((angle) => <path key={angle} d="M50 52 L46 -40 H54Z" fill="#5a3fb0" transform={`rotate(${angle} 50 52)`} />)}
    <path d="M50 0V26" stroke="#e8e6f7" strokeWidth="2" /><circle cx="50" cy="52" r="26" fill="#c9cdf2" />
    <path d="M26 43h48 M24 52h52 M26 61h48 M50 26v52 M40 28q-10 24 0 48 M60 28q10 24 0 48" fill="none" stroke="#6b63b5" strokeWidth="2" />
    <path d="M36 36h8v6h-8z M57 53h8v7h-8z" fill="#fff" />
  </Cover>,
  <Cover key="flower" background="#f3ead7">
    <path d="M50 54 V100 M50 84 Q66 82 70 68" fill="none" stroke="#3f7a56" strokeWidth="5" strokeLinecap="round" />
    {PETAL_ANGLES.map((angle) => <ellipse key={angle} cx="50" cy="24" rx="11" ry="16" fill="#ef7f9d" transform={`rotate(${angle} 50 42)`} />)}
    <circle cx="50" cy="42" r="9" fill="#f6b93b" />
  </Cover>,
  <Cover key="rings" background="#2f6f73">
    <circle cx="39" cy="56" r="21" fill="none" stroke="#f5c95c" strokeWidth="6" /><circle cx="62" cy="56" r="21" fill="none" stroke="#fbe7b0" strokeWidth="6" />
    <path d="M53 24 L62 14 L71 24 L62 35Z" fill="#fff" /><path d="M53 24 H71 L62 35Z" fill="#bfe9ea" />
  </Cover>,
];
