import React from 'react';
import { Shuffle } from 'lucide-react';

export type AvatarMood = 'idle' | 'happy' | 'excited' | 'sad';

export interface CuteAvatarDef {
  id: string;
  name: string;
  tagline: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
}

export const CUTE_AVATARS: CuteAvatarDef[] = [
  {
    id: 'mochi-cat',
    name: 'Mochi',
    tagline: 'Kucing Topi Sulap',
    bgFrom: '#FFE4E6',
    bgTo: '#FECDD3',
    accent: '#E11D48',
  },
  {
    id: 'cloud-panda',
    name: 'Awan',
    tagline: 'Panda Kacamata',
    bgFrom: '#E0F2FE',
    bgTo: '#BAE6FD',
    accent: '#0284C7',
  },
  {
    id: 'boba-bear',
    name: 'Boba',
    tagline: 'Beruang Rantai Emas',
    bgFrom: '#FEF3C7',
    bgTo: '#FDE68A',
    accent: '#D97706',
  },
  {
    id: 'yuzu-duck',
    name: 'Yuzu',
    tagline: 'Bebek Headphone DJ',
    bgFrom: '#FEF9C3',
    bgTo: '#FDE047',
    accent: '#EA580C',
  },
  {
    id: 'berry-bunny',
    name: 'Berry',
    tagline: 'Kelinci Pita & Kacamata',
    bgFrom: '#FCE7F3',
    bgTo: '#FBCFE8',
    accent: '#EC4899',
  },
  {
    id: 'matcha-frog',
    name: 'Matcha',
    tagline: 'Katak Mahkota & Dasi',
    bgFrom: '#DCFCE7',
    bgTo: '#BBF7D0',
    accent: '#16A34A',
  },
  {
    id: 'taro-fox',
    name: 'Taro',
    tagline: 'Rubah Pilot & Syal',
    bgFrom: '#FFEDD5',
    bgTo: '#FED7AA',
    accent: '#EA580C',
  },
  {
    id: 'star-shiba',
    name: 'Bintang',
    tagline: 'Shiba Bandana Ninja',
    bgFrom: '#FEF3C7',
    bgTo: '#FDBA74',
    accent: '#DC2626',
  },
  {
    id: 'peach-axolotl',
    name: 'Peach',
    tagline: 'Axolotl Topi Chef',
    bgFrom: '#FCE7F3',
    bgTo: '#FDA4AF',
    accent: '#E11D48',
  },
  {
    id: 'kiwi-dino',
    name: 'Kiwi',
    tagline: 'Dino Topi Baling-baling',
    bgFrom: '#D1FAE5',
    bgTo: '#6EE7B7',
    accent: '#059669',
  },
  {
    id: 'luna-owl',
    name: 'Luna',
    tagline: 'Owl Topi Penyihir',
    bgFrom: '#EDE9FE',
    bgTo: '#DDD6FE',
    accent: '#7C3AED',
  },
  {
    id: 'mango-penguin',
    name: 'Mango',
    tagline: 'Penguin Beanie & Syal',
    bgFrom: '#DBEAFE',
    bgTo: '#93C5FD',
    accent: '#2563EB',
  },
];

export function getAvatarById(id?: string): CuteAvatarDef {
  if (!id) return CUTE_AVATARS[0];
  return CUTE_AVATARS.find((a) => a.id === id) || CUTE_AVATARS[0];
}

export function getDeterministicAvatarId(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return CUTE_AVATARS[hash % CUTE_AVATARS.length].id;
}

/** Shared expressive eyes helper so every character blinks in idle, beams in happy/excited, and cries cutely in sad */
function renderEyes(
  cxL: number,
  cxR: number,
  cy: number,
  mood: AvatarMood,
  radius = 4.3
): React.ReactNode {
  if (mood === 'happy' || mood === 'excited') {
    return (
      <g>
        <path
          d={`M${cxL - 4.5} ${cy + 1} Q${cxL} ${cy - 5} ${cxL + 4.5} ${cy + 1}`}
          fill="none"
          stroke="#1E293B"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d={`M${cxR - 4.5} ${cy + 1} Q${cxR} ${cy - 5} ${cxR + 4.5} ${cy + 1}`}
          fill="none"
          stroke="#1E293B"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </g>
    );
  }
  if (mood === 'sad') {
    return (
      <g>
        {/* Sad tilted eyebrows */}
        <path
          d={`M${cxL - 5} ${cy - 4} L${cxL + 3} ${cy - 7}`}
          stroke="#334155"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d={`M${cxR + 5} ${cy - 4} L${cxR - 3} ${cy - 7}`}
          stroke="#334155"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx={cxL} cy={cy} r={radius} fill="#1E293B" />
        <circle cx={cxR} cy={cy} r={radius} fill="#1E293B" />
        {/* Big watery shine */}
        <circle cx={cxL - 1.2} cy={cy - 1.2} r={radius * 0.45} fill="#FFFFFF" />
        <circle cx={cxR - 1.2} cy={cy - 1.2} r={radius * 0.45} fill="#FFFFFF" />
        <circle cx={cxL + 1.4} cy={cy + 1.5} r={radius * 0.25} fill="#BAE6FD" />
        <circle cx={cxR + 1.4} cy={cy + 1.5} r={radius * 0.25} fill="#BAE6FD" />
        {/* Animated cute tear drop */}
        <path
          d={`M${cxR + 4.5} ${cy + 3} Q${cxR + 7} ${cy + 7} ${cxR + 4.5} ${cy + 9} Q${cxR + 2} ${cy + 7} ${cxR + 4.5} ${cy + 3} Z`}
          fill="#38BDF8"
          className="qv-tear"
        />
      </g>
    );
  }
  return (
    <g className="qv-eye-blink">
      <circle cx={cxL} cy={cy} r={radius} fill="#1E293B" />
      <circle cx={cxR} cy={cy} r={radius} fill="#1E293B" />
      <circle cx={cxL - 1.4} cy={cy - 1.4} r={radius * 0.37} fill="#FFFFFF" />
      <circle cx={cxR - 1.4} cy={cy - 1.4} r={radius * 0.37} fill="#FFFFFF" />
    </g>
  );
}

/** Shared expressive mouth helper */
function renderMouth(cx: number, cy: number, mood: AvatarMood, catStyle = false): React.ReactNode {
  if (mood === 'excited') {
    return (
      <g>
        <path
          d={`M${cx - 6.5} ${cy} Q${cx} ${cy + 9} ${cx + 6.5} ${cy} Z`}
          fill="#FB7185"
          stroke="#334155"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </g>
    );
  }
  if (mood === 'sad') {
    return (
      <path
        d={`M${cx - 5} ${cy + 4} Q${cx} ${cy - 1} ${cx + 5} ${cy + 4}`}
        fill="none"
        stroke="#334155"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    );
  }
  if (catStyle) {
    return (
      <path
        d={`M${cx - 6} ${cy + 1} Q${cx - 3} ${cy + 5} ${cx} ${cy} Q${cx + 3} ${cy + 5} ${cx + 6} ${cy + 1}`}
        fill="none"
        stroke="#334155"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    );
  }
  return (
    <path
      d={`M${cx - 5.5} ${cy} Q${cx} ${cy + 5.5} ${cx + 5.5} ${cy}`}
      fill="none"
      stroke="#334155"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  );
}

function renderCharacterFace(id: string, mood: AvatarMood): React.ReactNode {
  switch (id) {
    // 1. KUCING MEMAKAI TOPI SULAP BERBINTANG
    case 'mochi-cat':
      return (
        <g>
          {/* Ears */}
          <path d="M23 46 L25 25 L41 37 Z" fill="#FFF7ED" stroke="#334155" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M77 46 L75 25 L59 37 Z" fill="#FFF7ED" stroke="#334155" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M26 42 L28 30 L38 38 Z" fill="#FDA4AF" />
          <path d="M74 42 L72 30 L62 38 Z" fill="#FDA4AF" />
          {/* Head */}
          <ellipse cx="50" cy="60" rx="29" ry="24" fill="#FFF7ED" stroke="#334155" strokeWidth="2.5" />
          {/* Stylish Top Hat (Topi Sulap) */}
          <g transform="rotate(-7 50 32)">
            <ellipse cx="50" cy="34" rx="24" ry="5" fill="#1E293B" stroke="#0F172A" strokeWidth="2" />
            <rect x="35" y="10" width="30" height="24" rx="4" fill="#1E293B" stroke="#0F172A" strokeWidth="2" />
            <rect x="35" y="25" width="30" height="6" fill="#E11D48" />
            <polygon points="50,14 52,19 57,19 53,22 54.5,27 50,24 45.5,27 47,22 43,19 48,19" fill="#FACC15" className="qv-glint" />
          </g>
          {/* Eyes */}
          {renderEyes(38, 62, 57, mood)}
          {/* Cheeks */}
          <ellipse cx="29" cy="64" rx="4.8" ry="2.8" fill="#FDA4AF" opacity="0.85" />
          <ellipse cx="71" cy="64" rx="4.8" ry="2.8" fill="#FDA4AF" opacity="0.85" />
          {/* Nose & Mouth */}
          <polygon points="47,62 53,62 50,65.2" fill="#FB7185" />
          {renderMouth(50, 66.5, mood, true)}
          {/* Whiskers */}
          <path d="M17 59 L26 61 M17 65 L26 64 M83 59 L74 61 M83 65 L74 64" stroke="#64748B" strokeWidth="1.9" strokeLinecap="round" />
        </g>
      );

    // 2. PANDA MEMAKAI KACAMATA KEREN
    case 'cloud-panda':
      return (
        <g>
          {/* Black Ears */}
          <circle cx="27" cy="31" r="10.5" fill="#1E293B" />
          <circle cx="73" cy="31" r="10.5" fill="#1E293B" />
          {/* Head */}
          <circle cx="50" cy="56" r="29" fill="#FFFFFF" stroke="#334155" strokeWidth="2.5" />
          {/* Eye patches */}
          <ellipse cx="36" cy="54" rx="9" ry="7.2" transform="rotate(-10 36 54)" fill="#1E293B" />
          <ellipse cx="64" cy="54" rx="9" ry="7.2" transform="rotate(10 64 54)" fill="#1E293B" />
          {/* Stylish Cool Glasses (Kacamata) */}
          <g>
            <rect x="24" y="45" width="22" height="15" rx="5" fill={mood === 'sad' ? '#38BDF8' : '#0EA5E9'} fillOpacity="0.82" stroke="#0F172A" strokeWidth="2.6" />
            <rect x="54" y="45" width="22" height="15" rx="5" fill={mood === 'sad' ? '#38BDF8' : '#0EA5E9'} fillOpacity="0.82" stroke="#0F172A" strokeWidth="2.6" />
            <path d="M46 51 L54 51" stroke="#0F172A" strokeWidth="2.8" />
            <path d="M20 49 L24 50 M76 50 L80 49" stroke="#0F172A" strokeWidth="2.5" strokeLinecap="round" />
            {/* Animated lens glint */}
            <path d="M29 48 L35 56 M34 48 L38 53" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" className="qv-glint" />
            <path d="M59 48 L65 56 M64 48 L68 53" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" className="qv-glint" />
            {/* Expressive eyebrows above glasses */}
            {mood === 'excited' && (
              <>
                <path d="M28 41 Q35 37 42 41" fill="none" stroke="#1E293B" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M58 41 Q65 37 72 41" fill="none" stroke="#1E293B" strokeWidth="2.2" strokeLinecap="round" />
              </>
            )}
            {mood === 'sad' && (
              <path
                d="M73 60 Q76 64 73 66 Q70 64 73 60 Z"
                fill="#38BDF8"
                className="qv-tear"
              />
            )}
          </g>
          {/* Cheeks */}
          <ellipse cx="27" cy="65" rx="4.8" ry="2.8" fill="#FDA4AF" opacity="0.85" />
          <ellipse cx="73" cy="65" rx="4.8" ry="2.8" fill="#FDA4AF" opacity="0.85" />
          {/* Nose & Mouth */}
          <ellipse cx="50" cy="63" rx="4" ry="2.5" fill="#1E293B" />
          {renderMouth(50, 67, mood, true)}
        </g>
      );

    // 3. BERUANG MEMAKAI KALUNG RANTAI EMAS
    case 'boba-bear':
      return (
        <g>
          {/* Round Ears */}
          <circle cx="27" cy="29" r="10.5" fill="#B45309" stroke="#334155" strokeWidth="2.4" />
          <circle cx="73" cy="29" r="10.5" fill="#B45309" stroke="#334155" strokeWidth="2.4" />
          <circle cx="27" cy="29" r="5" fill="#FDE68A" />
          <circle cx="73" cy="29" r="5" fill="#FDE68A" />
          {/* Shoulders for Gold Chain */}
          <path d="M24 85 Q50 75 76 85 L78 96 L22 96 Z" fill="#92400E" stroke="#334155" strokeWidth="2.2" />
          {/* Head */}
          <circle cx="50" cy="52" r="28" fill="#D97706" stroke="#334155" strokeWidth="2.5" />
          {/* Muzzle */}
          <ellipse cx="50" cy="60" rx="12.5" ry="9.5" fill="#FEF3C7" />
          {/* Eyes */}
          {renderEyes(38, 62, 48, mood)}
          {/* Cheeks */}
          <ellipse cx="29" cy="56" rx="4.6" ry="2.8" fill="#FCA5A5" opacity="0.85" />
          <ellipse cx="71" cy="56" rx="4.6" ry="2.8" fill="#FCA5A5" opacity="0.85" />
          {/* Nose & Mouth */}
          <ellipse cx="50" cy="56.5" rx="3.8" ry="2.6" fill="#451A03" />
          {renderMouth(50, 61.5, mood)}
          {/* Bling Gold Chain Necklace (Kalung Rantai Emas) */}
          <g>
            <path
              d="M30 77 Q50 91 70 77"
              fill="none"
              stroke="#B45309"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d="M30 77 Q50 91 70 77"
              fill="none"
              stroke="#FACC15"
              strokeWidth="4"
              strokeDasharray="4 3"
              strokeLinecap="round"
            />
            {/* Gold Medallion Pendant */}
            <circle cx="50" cy="87" r="6.5" fill="#FACC15" stroke="#B45309" strokeWidth="2" />
            <polygon
              points="50,82.5 51.3,85.5 54.5,85.8 52,87.8 52.8,90.8 50,89.1 47.2,90.8 48,87.8 45.5,85.8 48.7,85.5"
              fill="#FEF9C3"
              className="qv-glint"
            />
          </g>
        </g>
      );

    // 4. BEBEK MEMAKAI HEADPHONE DJ
    case 'yuzu-duck':
      return (
        <g>
          {/* Headphone Band */}
          <path d="M18 54 C18 20 82 20 82 54" fill="none" stroke="#1E293B" strokeWidth="6" strokeLinecap="round" />
          <path d="M21 52 C21 24 79 24 79 52" fill="none" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
          {/* Hair tuft */}
          <path d="M47 28 Q45 18 51 21 Q55 16 54 28" fill="#FACC15" stroke="#334155" strokeWidth="2" strokeLinejoin="round" />
          {/* Head */}
          <circle cx="50" cy="56" r="28" fill="#FEF08A" stroke="#334155" strokeWidth="2.5" />
          {/* Headphone Ear Cups */}
          <rect x="14" y="45" width="10" height="22" rx="5" fill="#1E293B" stroke="#0F172A" strokeWidth="2" />
          <rect x="76" y="45" width="10" height="22" rx="5" fill="#1E293B" stroke="#0F172A" strokeWidth="2" />
          <rect x="16" y="49" width="4" height="14" rx="2" fill="#EC4899" className="qv-glint" />
          <rect x="80" y="49" width="4" height="14" rx="2" fill="#EC4899" className="qv-glint" />
          {/* Eyes */}
          {renderEyes(38, 62, 52, mood)}
          {/* Cheeks */}
          <ellipse cx="29" cy="60" rx="4.8" ry="3" fill="#FDA4AF" opacity="0.85" />
          <ellipse cx="71" cy="60" rx="4.8" ry="3" fill="#FDA4AF" opacity="0.85" />
          {/* Beak */}
          <ellipse cx="50" cy="62" rx="10" ry="5.8" fill="#FB923C" stroke="#334155" strokeWidth="2.2" />
          {mood === 'sad' ? (
            <path d="M44 64 Q50 61 56 64" fill="none" stroke="#9A3412" strokeWidth="1.9" strokeLinecap="round" />
          ) : (
            <path d="M43 61.5 Q50 66 57 61.5" fill="none" stroke="#9A3412" strokeWidth="1.9" strokeLinecap="round" />
          )}
        </g>
      );

    // 5. KELINCI MEMAKAI PITA BESAR & KACAMATA BULAT
    case 'berry-bunny':
      return (
        <g>
          {/* Tall Ears */}
          <ellipse cx="36" cy="24" rx="7.5" ry="17" transform="rotate(-10 36 24)" fill="#FFF1F2" stroke="#334155" strokeWidth="2.3" />
          <ellipse cx="64" cy="24" rx="7.5" ry="17" transform="rotate(10 64 24)" fill="#FFF1F2" stroke="#334155" strokeWidth="2.3" />
          <ellipse cx="36" cy="25" rx="3.8" ry="11" transform="rotate(-10 36 25)" fill="#F9A8D4" />
          <ellipse cx="64" cy="25" rx="3.8" ry="11" transform="rotate(10 64 25)" fill="#F9A8D4" />
          {/* Big Cute Ribbon Bow on ear */}
          <g transform="translate(59, 32) rotate(14)">
            <ellipse cx="-8" cy="0" rx="8" ry="5" fill="#EC4899" stroke="#831843" strokeWidth="1.8" />
            <ellipse cx="8" cy="0" rx="8" ry="5" fill="#EC4899" stroke="#831843" strokeWidth="1.8" />
            <circle cx="0" cy="0" r="3.8" fill="#F472B6" stroke="#831843" strokeWidth="1.8" />
          </g>
          {/* Head */}
          <ellipse cx="50" cy="60" rx="28" ry="24" fill="#FFF1F2" stroke="#334155" strokeWidth="2.5" />
          {/* Eyes */}
          {renderEyes(38, 62, 57, mood, 4)}
          {/* Round Smart Glasses */}
          <circle cx="38" cy="57" r="9" fill="none" stroke="#DB2777" strokeWidth="2.2" />
          <circle cx="62" cy="57" r="9" fill="none" stroke="#DB2777" strokeWidth="2.2" />
          <path d="M47 57 L53 57" stroke="#DB2777" strokeWidth="2.2" />
          {/* Cheeks */}
          <ellipse cx="29" cy="65" rx="4.5" ry="2.8" fill="#F472B6" opacity="0.55" />
          <ellipse cx="71" cy="65" rx="4.5" ry="2.8" fill="#F472B6" opacity="0.55" />
          {/* Nose & Mouth */}
          <ellipse cx="50" cy="63" rx="2.8" ry="2" fill="#EC4899" />
          {renderMouth(50, 67, mood, true)}
        </g>
      );

    // 6. KATAK PANGERAN MEMAKAI MAHKOTA & DASI KUPU-KUPU
    case 'matcha-frog':
      return (
        <g>
          {/* Eye bumps */}
          <circle cx="33" cy="37" r="11.5" fill="#4ADE80" stroke="#334155" strokeWidth="2.4" />
          <circle cx="67" cy="37" r="11.5" fill="#4ADE80" stroke="#334155" strokeWidth="2.4" />
          {/* Mini Prince Crown */}
          <path d="M40 31 L38 17 L45 23 L50 14 L55 23 L62 17 L60 31 Z" fill="#FACC15" stroke="#B45309" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="50" cy="24" r="2.2" fill="#EF4444" className="qv-glint" />
          {/* Head */}
          <ellipse cx="50" cy="58" rx="31" ry="23" fill="#4ADE80" stroke="#334155" strokeWidth="2.5" />
          <ellipse cx="50" cy="68" rx="19" ry="10" fill="#DCFCE7" />
          {/* Eyes */}
          <circle cx="33" cy="37" r="6.8" fill="#FFFFFF" />
          <circle cx="67" cy="37" r="6.8" fill="#FFFFFF" />
          {renderEyes(33, 67, 37, mood, 4)}
          {/* Cheeks */}
          <ellipse cx="26" cy="58" rx="5" ry="3" fill="#FDA4AF" opacity="0.85" />
          <ellipse cx="74" cy="58" rx="5" ry="3" fill="#FDA4AF" opacity="0.85" />
          {/* Mouth */}
          {renderMouth(50, 59, mood)}
          {/* Cute Red Bowtie (Dasi Kupu-kupu) */}
          <g transform="translate(50, 82)">
            <polygon points="-11,-6 0,0 -11,6" fill="#EF4444" stroke="#7F1D1D" strokeWidth="1.8" strokeLinejoin="round" />
            <polygon points="11,-6 0,0 11,6" fill="#EF4444" stroke="#7F1D1D" strokeWidth="1.8" strokeLinejoin="round" />
            <circle cx="0" cy="0" r="3.2" fill="#FCA5A5" stroke="#7F1D1D" strokeWidth="1.6" />
          </g>
        </g>
      );

    // 7. RUBAH PILOT MEMAKAI KACAMATA PILOT & SYAL
    case 'taro-fox':
      return (
        <g>
          {/* Pointy Ears */}
          <path d="M22 45 L24 16 L45 33 Z" fill="#FB923C" stroke="#334155" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M78 45 L76 16 L55 33 Z" fill="#FB923C" stroke="#334155" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M26 39 L27 23 L40 34 Z" fill="#FFF7ED" />
          <path d="M74 39 L73 23 L60 34 Z" fill="#FFF7ED" />
          {/* Head */}
          <ellipse cx="50" cy="55" rx="30" ry="25" fill="#FB923C" stroke="#334155" strokeWidth="2.5" />
          <path d="M22 57 Q36 53 50 65 Q64 53 78 57 Q73 80 50 80 Q27 80 22 57 Z" fill="#FFF7ED" />
          {/* Aviator Pilot Goggles on Forehead */}
          <rect x="24" y="34" width="52" height="5" rx="2.5" fill="#78350F" />
          <circle cx="38" cy="36" r="7.5" fill="#38BDF8" stroke="#78350F" strokeWidth="2.6" />
          <circle cx="62" cy="36" r="7.5" fill="#38BDF8" stroke="#78350F" strokeWidth="2.6" />
          <circle cx="35.5" cy="33.5" r="2.2" fill="#FFFFFF" className="qv-glint" />
          <circle cx="59.5" cy="33.5" r="2.2" fill="#FFFFFF" className="qv-glint" />
          {/* Eyes */}
          {renderEyes(37, 63, 54, mood)}
          {/* Blush */}
          <ellipse cx="29" cy="62" rx="4.5" ry="2.6" fill="#FDA4AF" opacity="0.8" />
          <ellipse cx="71" cy="62" rx="4.5" ry="2.6" fill="#FDA4AF" opacity="0.8" />
          {/* Nose & Mouth */}
          <polygon points="46,60 54,60 50,64" fill="#1E293B" />
          {renderMouth(50, 66, mood)}
          {/* Cozy Red Pilot Scarf (Syal) */}
          <path d="M28 77 Q50 86 72 77 L70 86 Q50 93 30 86 Z" fill="#E11D48" stroke="#881337" strokeWidth="2" />
          <path d="M60 82 L67 93 L58 94 L54 84 Z" fill="#F43F5E" stroke="#881337" strokeWidth="1.8" />
        </g>
      );

    // 8. SHIBA MEMAKAI BANDANA NINJA
    case 'star-shiba':
      return (
        <g>
          {/* Ears */}
          <path d="M23 42 L28 17 L44 31 Z" fill="#F59E0B" stroke="#334155" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M77 42 L72 17 L56 31 Z" fill="#F59E0B" stroke="#334155" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M28 36 L30 23 L40 32 Z" fill="#FEF3C7" />
          <path d="M72 36 L70 23 L60 32 Z" fill="#FEF3C7" />
          {/* Ninja headband ribbon tails */}
          <path d="M78 40 L92 34 L89 44 Z" fill="#DC2626" stroke="#7F1D1D" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M78 43 L91 49 L85 54 Z" fill="#EF4444" stroke="#7F1D1D" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Head */}
          <ellipse cx="50" cy="57" rx="30" ry="25" fill="#F59E0B" stroke="#334155" strokeWidth="2.5" />
          <ellipse cx="50" cy="66" rx="22" ry="15" fill="#FFFBEB" />
          {/* Red Ninja Headband + Silver Plate */}
          <path d="M21 44 Q50 37 79 44 L78 51 Q50 45 22 51 Z" fill="#DC2626" stroke="#7F1D1D" strokeWidth="2" />
          <rect x="40" y="39" width="20" height="9" rx="2.5" fill="#CBD5E1" stroke="#334155" strokeWidth="1.8" />
          <circle cx="50" cy="43.5" r="2.2" fill="#FACC15" className="qv-glint" />
          {/* Eyes */}
          {renderEyes(37, 63, 57, mood)}
          {/* Cheeks */}
          <ellipse cx="29" cy="64" rx="4.6" ry="2.8" fill="#FDA4AF" opacity="0.8" />
          <ellipse cx="71" cy="64" rx="4.6" ry="2.8" fill="#FDA4AF" opacity="0.8" />
          {/* Nose & Mouth */}
          <ellipse cx="50" cy="61.5" rx="3.8" ry="2.6" fill="#1E293B" />
          {renderMouth(50, 66, mood)}
        </g>
      );

    // 9. AXOLOTL MEMAKAI TOPI CHEF (KOKI)
    case 'peach-axolotl':
      return (
        <g>
          {/* Frilly Gills */}
          <path d="M22 50 L10 42 M20 59 L8 59 M22 68 L11 74" stroke="#F43F5E" strokeWidth="5.2" strokeLinecap="round" />
          <path d="M78 50 L90 42 M80 59 L92 59 M78 68 L89 74" stroke="#F43F5E" strokeWidth="5.2" strokeLinecap="round" />
          {/* Head */}
          <ellipse cx="50" cy="60" rx="29" ry="24" fill="#FBCFE8" stroke="#334155" strokeWidth="2.5" />
          {/* Puffy White Chef Hat (Topi Koki) */}
          <g>
            <circle cx="37" cy="24" r="10" fill="#FFFFFF" stroke="#334155" strokeWidth="2.2" />
            <circle cx="50" cy="19" r="12" fill="#FFFFFF" stroke="#334155" strokeWidth="2.2" />
            <circle cx="63" cy="24" r="10" fill="#FFFFFF" stroke="#334155" strokeWidth="2.2" />
            <rect x="33" y="25" width="34" height="14" rx="3" fill="#FFFFFF" stroke="#334155" strokeWidth="2.2" />
            <rect x="33" y="33" width="34" height="5" fill="#F43F5E" />
          </g>
          {/* Eyes */}
          {renderEyes(37, 63, 57, mood)}
          {/* Cheeks */}
          <ellipse cx="29" cy="65" rx="4.8" ry="2.8" fill="#FB7185" opacity="0.7" />
          <ellipse cx="71" cy="65" rx="4.8" ry="2.8" fill="#FB7185" opacity="0.7" />
          {/* Cute Chef Mustache & Smile */}
          <path d="M40 64 Q45 60 50 64 Q55 60 60 64" fill="none" stroke="#9F1239" strokeWidth="2.6" strokeLinecap="round" />
          {renderMouth(50, 67, mood)}
        </g>
      );

    // 10. BAYI DINO MEMAKAI TOPI BALING-BALING BERPUTAR
    case 'kiwi-dino':
      return (
        <g>
          {/* Head */}
          <ellipse cx="50" cy="60" rx="29" ry="25" fill="#34D399" stroke="#334155" strokeWidth="2.5" />
          <ellipse cx="50" cy="73" rx="17" ry="9" fill="#ECFDF5" />
          {/* Colorful Propeller Cap (Topi Baling-baling) */}
          <g>
            <path d="M27 42 Q50 18 73 42 Z" fill="#3B82F6" stroke="#1E293B" strokeWidth="2.2" />
            <path d="M39 42 Q50 22 61 42 Z" fill="#FACC15" stroke="#1E293B" strokeWidth="1.8" />
            <path d="M25 42 Q50 38 75 42 L77 45 Q50 42 23 45 Z" fill="#EF4444" stroke="#1E293B" strokeWidth="1.8" />
            {/* Spinning Propeller */}
            <line x1="50" y1="22" x2="50" y2="29" stroke="#334155" strokeWidth="2.5" />
            <g className="qv-propeller">
              <ellipse cx="42" cy="21" rx="8.5" ry="3" fill="#FACC15" stroke="#334155" strokeWidth="1.6" />
              <ellipse cx="58" cy="21" rx="8.5" ry="3" fill="#F43F5E" stroke="#334155" strokeWidth="1.6" />
              <circle cx="50" cy="21" r="2.8" fill="#FFFFFF" stroke="#334155" strokeWidth="1.6" />
            </g>
          </g>
          {/* Eyes */}
          {renderEyes(37, 63, 56, mood)}
          {/* Cheeks */}
          <ellipse cx="29" cy="64" rx="4.8" ry="2.8" fill="#FDA4AF" opacity="0.8" />
          <ellipse cx="71" cy="64" rx="4.8" ry="2.8" fill="#FDA4AF" opacity="0.8" />
          {/* Smile + tiny tooth */}
          {renderMouth(50, 64, mood)}
          {mood !== 'sad' && <polygon points="44,66 47,70 49,67" fill="#FFFFFF" />}
        </g>
      );

    // 11. BURUNG HANTU MEMAKAI TOPI PENYIHIR BERBINTANG
    case 'luna-owl':
      return (
        <g>
          {/* Head */}
          <circle cx="50" cy="60" r="28" fill="#A78BFA" stroke="#334155" strokeWidth="2.5" />
          {/* Wizard Hat (Topi Penyihir) */}
          <g transform="rotate(5 50 35)">
            <ellipse cx="50" cy="37" rx="29" ry="6" fill="#4C1D95" stroke="#1E1B4B" strokeWidth="2.2" />
            <path d="M32 36 L52 7 L68 36 Z" fill="#5B21B6" stroke="#1E1B4B" strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M35 32 Q50 36 65 32" fill="none" stroke="#FACC15" strokeWidth="3.5" />
            <circle cx="51" cy="22" r="2.5" fill="#FDE047" className="qv-glint" />
            <circle cx="44" cy="28" r="1.6" fill="#FDE047" />
          </g>
          {/* Eye rings */}
          <circle cx="37" cy="57" r="10.5" fill="#F5F3FF" stroke="#334155" strokeWidth="2" />
          <circle cx="63" cy="57" r="10.5" fill="#F5F3FF" stroke="#334155" strokeWidth="2" />
          {renderEyes(37, 63, 57, mood, 4.8)}
          {/* Beak */}
          <polygon points="46,63 54,63 50,70" fill="#FBBF24" stroke="#334155" strokeWidth="2" strokeLinejoin="round" />
          {/* Blush */}
          <ellipse cx="26" cy="67" rx="4.2" ry="2.6" fill="#F472B6" opacity="0.7" />
          <ellipse cx="74" cy="67" rx="4.2" ry="2.6" fill="#F472B6" opacity="0.7" />
        </g>
      );

    // 12. PENGUIN MEMAKAI TOPI BEANIE POM-POM & SYAL
    case 'mango-penguin':
    default:
      return (
        <g>
          {/* Head */}
          <circle cx="50" cy="58" r="28" fill="#3B82F6" stroke="#334155" strokeWidth="2.5" />
          {/* White face heart */}
          <path d="M27 59 Q27 42 41 44 Q50 47 50 53 Q50 47 59 44 Q73 42 73 59 Q73 84 50 84 Q27 84 27 59 Z" fill="#FFFFFF" />
          {/* Cozy Striped Beanie + Pom-pom */}
          <g>
            <circle cx="50" cy="15" r="6" fill="#FEF08A" stroke="#334155" strokeWidth="2" />
            <path d="M25 40 C26 19 74 19 75 40 Z" fill="#F43F5E" stroke="#334155" strokeWidth="2.2" />
            <path d="M29 31 Q50 26 71 31" fill="none" stroke="#FEF08A" strokeWidth="3.5" />
            <rect x="23" y="36" width="54" height="8" rx="4" fill="#E11D48" stroke="#334155" strokeWidth="2" />
          </g>
          {/* Eyes */}
          {renderEyes(38, 62, 57, mood)}
          {/* Cheeks */}
          <ellipse cx="29" cy="64" rx="4.5" ry="2.8" fill="#FDA4AF" opacity="0.85" />
          <ellipse cx="71" cy="64" rx="4.5" ry="2.8" fill="#FDA4AF" opacity="0.85" />
          {/* Beak */}
          <ellipse cx="50" cy="64" rx="7.2" ry="4.2" fill="#FACC15" stroke="#334155" strokeWidth="2" />
          {/* Striped Winter Scarf */}
          <path d="M27 80 Q50 89 73 80 L71 88 Q50 95 29 88 Z" fill="#10B981" stroke="#065F46" strokeWidth="2" />
          <path d="M36 83 L38 90 M50 85 L50 92 M64 83 L62 90" stroke="#FEF08A" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      );
  }
}

interface CuteAvatarProps {
  avatarId?: string;
  size?: number;
  className?: string;
  showCrown?: boolean;
  bounce?: boolean;
  mood?: AvatarMood;
}

export const CuteAvatar: React.FC<CuteAvatarProps> = ({
  avatarId,
  size = 48,
  className = '',
  showCrown = false,
  bounce = false,
  mood = 'idle',
}) => {
  const def = getAvatarById(avatarId);
  const gradId = `grad_${def.id}_${size}_${mood}`;

  const headMotionClass =
    mood === 'excited'
      ? 'qv-head-excited'
      : mood === 'sad'
        ? 'qv-head-sad'
        : 'qv-head-idle';

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${
        bounce ? 'animate-bounce' : ''
      } ${className}`}
      style={{ width: size, height: size }}
    >
      {showCrown && (
        <svg
          viewBox="0 0 60 36"
          className="absolute -top-[38%] left-1/2 -translate-x-1/2 drop-shadow-md pointer-events-none z-10"
          style={{ width: size * 0.62, height: size * 0.42 }}
          aria-hidden="true"
        >
          <path
            d="M6 30 L2 10 L18 20 L30 4 L42 20 L58 10 L54 30 Z"
            fill="#FACC15"
            stroke="#B45309"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <circle cx="30" cy="4" r="3.5" fill="#FEF08A" />
          <circle cx="2" cy="10" r="3" fill="#FEF08A" />
          <circle cx="58" cy="10" r="3" fill="#FEF08A" />
          <circle cx="30" cy="22" r="3" fill="#EF4444" />
          <circle cx="18" cy="24" r="2.2" fill="#3B82F6" />
          <circle cx="42" cy="24" r="2.2" fill="#10B981" />
        </svg>
      )}
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        className="rounded-full shadow-sm overflow-visible"
        aria-label={`${def.name} — ${def.tagline}`}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={def.bgFrom} />
            <stop offset="100%" stopColor={def.bgTo} />
          </linearGradient>
        </defs>
        <circle
          cx="50"
          cy="50"
          r="48"
          fill={`url(#${gradId})`}
          stroke="rgba(255,255,255,0.85)"
          strokeWidth="3"
        />
        <g className={headMotionClass}>{renderCharacterFace(def.id, mood)}</g>
        {/* Joyful sparkles when excited */}
        {mood === 'excited' && (
          <g className="qv-glint" pointerEvents="none">
            <polygon points="14,18 16,22 20,24 16,26 14,30 12,26 8,24 12,22" fill="#FACC15" />
            <polygon points="86,16 88,20 92,22 88,24 86,28 84,24 80,22 84,20" fill="#F472B6" />
          </g>
        )}
      </svg>
    </div>
  );
};

interface FullBodyPalette {
  body: string;
  belly: string;
  paw: string;
  tail?: string;
}

const FULL_BODY_PALETTES: Record<string, FullBodyPalette> = {
  'mochi-cat': { body: '#FFF7ED', belly: '#FFE4E6', paw: '#FED7AA', tail: '#FDBA74' },
  'cloud-panda': { body: '#1E293B', belly: '#FFFFFF', paw: '#1E293B', tail: '#1E293B' },
  'boba-bear': { body: '#D97706', belly: '#FEF3C7', paw: '#B45309', tail: '#B45309' },
  'yuzu-duck': { body: '#FEF08A', belly: '#FEF9C3', paw: '#FB923C' },
  'berry-bunny': { body: '#FFF1F2', belly: '#FCE7F3', paw: '#F9A8D4', tail: '#FFFFFF' },
  'matcha-frog': { body: '#4ADE80', belly: '#DCFCE7', paw: '#22C55E' },
  'taro-fox': { body: '#FB923C', belly: '#FFF7ED', paw: '#78350F', tail: '#FB923C' },
  'star-shiba': { body: '#F59E0B', belly: '#FFFBEB', paw: '#FEF3C7', tail: '#F59E0B' },
  'peach-axolotl': { body: '#FBCFE8', belly: '#FFF1F2', paw: '#F472B6', tail: '#F43F5E' },
  'kiwi-dino': { body: '#34D399', belly: '#ECFDF5', paw: '#10B981', tail: '#34D399' },
  'luna-owl': { body: '#A78BFA', belly: '#EDE9FE', paw: '#FBBF24' },
  'mango-penguin': { body: '#3B82F6', belly: '#FFFFFF', paw: '#FACC15' },
};

interface FullBodyChampionAvatarProps {
  avatarId?: string;
  rank: number;
  size?: number;
  className?: string;
}

export const FullBodyChampionAvatar: React.FC<FullBodyChampionAvatarProps> = ({
  avatarId,
  rank,
  size = 140,
  className = '',
}) => {
  const def = getAvatarById(avatarId);
  const palette = FULL_BODY_PALETTES[def.id] || FULL_BODY_PALETTES['mochi-cat'];
  const danceClass =
    rank === 1 ? 'qv-dance-1' : rank % 2 === 0 ? 'qv-dance-2' : 'qv-dance-3';
  const height = Math.round(size * 1.38);

  return (
    <div
      className={`relative inline-flex items-end justify-center shrink-0 select-none ${className}`}
      style={{ width: size, height }}
    >
      <svg
        viewBox="0 0 120 165"
        width={size}
        height={height}
        className="overflow-visible"
        aria-label={`${def.name} Juara ${rank}`}
      >
        {/* Ground shadow on podium */}
        <ellipse cx="60" cy="158" rx="34" ry="6" fill="rgba(15,23,42,0.35)" />

        {/* Full dancing character group */}
        <g className={danceClass}>
          {/* Cute Wagging Tail behind body */}
          {palette.tail && (
            <g className="qv-tail">
              <path
                d="M78 130 Q104 122 102 106 Q100 98 93 104 Q91 116 76 122 Z"
                fill={palette.tail}
                stroke="#334155"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
            </g>
          )}

          {/* Left Dancing Foot */}
          <g className="qv-foot-l">
            <ellipse
              cx="45"
              cy="148"
              rx="11"
              ry="7.5"
              fill={palette.paw}
              stroke="#334155"
              strokeWidth="2.4"
            />
          </g>

          {/* Right Dancing Foot */}
          <g className="qv-foot-r">
            <ellipse
              cx="75"
              cy="148"
              rx="11"
              ry="7.5"
              fill={palette.paw}
              stroke="#334155"
              strokeWidth="2.4"
            />
          </g>

          {/* Left Waving/Cheering Arm */}
          <g className="qv-arm-l">
            <ellipse
              cx="26"
              cy="112"
              rx="13"
              ry="8"
              transform="rotate(-32 26 112)"
              fill={palette.body}
              stroke="#334155"
              strokeWidth="2.4"
            />
            <circle cx="17" cy="106" r="4" fill={palette.paw} />
          </g>

          {/* Right Waving/Cheering Arm (+ Mini Trophy / Star Wand for Rank 1!) */}
          <g className="qv-arm-r">
            <ellipse
              cx="94"
              cy="112"
              rx="13"
              ry="8"
              transform="rotate(32 94 112)"
              fill={palette.body}
              stroke="#334155"
              strokeWidth="2.4"
            />
            <circle cx="103" cy="106" r="4" fill={palette.paw} />
            {rank === 1 && (
              <g transform="translate(103, 92) rotate(14)">
                {/* Mini Golden Champion Trophy */}
                <path
                  d="M-7 -6 L7 -6 L5 4 Q0 8 -5 4 Z"
                  fill="#FACC15"
                  stroke="#B45309"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path d="M-7 -4 Q-11 -3 -9 1 Q-7 3 -5 2" fill="none" stroke="#B45309" strokeWidth="1.6" />
                <path d="M7 -4 Q11 -3 9 1 Q7 3 5 2" fill="none" stroke="#B45309" strokeWidth="1.6" />
                <rect x="-1.8" y="5" width="3.6" height="5" fill="#B45309" />
                <rect x="-5" y="10" width="10" height="3" rx="1" fill="#FACC15" stroke="#B45309" strokeWidth="1.4" />
              </g>
            )}
            {rank === 2 && (
              <g transform="translate(104, 96) rotate(16)">
                {/* Silver Sparkle Star */}
                <polygon
                  points="0,-9 2.5,-2.5 9,-2.5 3.8,1.5 5.8,8 0,4 -5.8,8 -3.8,1.5 -9,-2.5 -2.5,-2.5"
                  fill="#E2E8F0"
                  stroke="#475569"
                  strokeWidth="1.5"
                  className="qv-glint"
                />
              </g>
            )}
            {rank >= 3 && (
              <g transform="translate(104, 96) rotate(16)">
                {/* Celebration Pom/Star */}
                <circle
                  cx="0"
                  cy="0"
                  r="6.5"
                  fill={rank === 3 ? '#FB923C' : '#38BDF8'}
                  stroke={rank === 3 ? '#9A3412' : '#0369A1'}
                  strokeWidth="1.6"
                />
                <circle
                  cx="0"
                  cy="0"
                  r="3"
                  fill={rank === 3 ? '#FED7AA' : '#E0F2FE'}
                  className="qv-glint"
                />
              </g>
            )}
          </g>

          {/* Chubby Cute Torso */}
          <ellipse
            cx="60"
            cy="122"
            rx="27"
            ry="26"
            fill={palette.body}
            stroke="#334155"
            strokeWidth="2.6"
          />
          {/* Tummy Patch */}
          <ellipse cx="60" cy="126" rx="16.5" ry="17" fill={palette.belly} />

          {/* Rank Medal Ribbon on Chest */}
          <path
            d="M51 102 L60 116 L69 102"
            fill="none"
            stroke={rank === 1 ? '#EF4444' : rank === 2 ? '#3B82F6' : rank === 3 ? '#10B981' : '#8B5CF6'}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx="60"
            cy="118"
            r="6.5"
            fill={rank === 1 ? '#FACC15' : rank === 2 ? '#CBD5E1' : rank === 3 ? '#FB923C' : '#A78BFA'}
            stroke="#334155"
            strokeWidth="1.8"
          />
          <text
            x="60"
            y="121"
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="900"
            fill="#0F172A"
            fontFamily="monospace"
          >
            {rank}
          </text>

          {/* Expressive Character Head (reusing exact accessorized character art!) */}
          <g transform="translate(10, 14)">
            {renderCharacterFace(def.id, 'excited')}
          </g>

          {/* Golden Champion Crown on top of Rank 1 */}
          {rank === 1 && (
            <g transform="translate(36, -6)">
              <path
                d="M6 26 L2 8 L16 17 L24 2 L32 17 L46 8 L42 26 Z"
                fill="#FACC15"
                stroke="#B45309"
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              <circle cx="24" cy="2" r="3" fill="#FEF08A" />
              <circle cx="2" cy="8" r="2.5" fill="#FEF08A" />
              <circle cx="46" cy="8" r="2.5" fill="#FEF08A" />
              <circle cx="24" cy="18" r="2.6" fill="#EF4444" className="qv-glint" />
            </g>
          )}

          {/* Celebration sparkles around dancing character */}
          <g className="qv-glint" pointerEvents="none">
            <polygon points="12,34 14,38 18,40 14,42 12,46 10,42 6,40 10,38" fill="#FACC15" />
            <polygon points="108,28 110,32 114,34 110,36 108,40 106,36 102,34 106,32" fill="#F472B6" />
          </g>
        </g>
      </svg>
    </div>
  );
};

interface AvatarPickerProps {
  selectedId: string;
  onSelect: (id: string) => void;
}

export const AvatarPicker: React.FC<AvatarPickerProps> = ({ selectedId, onSelect }) => {
  const selected = getAvatarById(selectedId);

  const pickRandom = () => {
    const others = CUTE_AVATARS.filter((a) => a.id !== selectedId);
    const next = others[Math.floor(Math.random() * others.length)] || CUTE_AVATARS[0];
    onSelect(next.id);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-slate-300">
          Karakter Unik: <span className="text-amber-300 font-semibold">{selected.name}</span> ({selected.tagline})
        </label>
        <button
          type="button"
          onClick={pickRandom}
          className="px-2.5 py-1 text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer"
        >
          <Shuffle className="w-3 h-3" />
          Acak
        </button>
      </div>

      <div className="grid grid-cols-6 gap-2">
        {CUTE_AVATARS.map((av) => {
          const isSelected = av.id === selectedId;
          return (
            <button
              key={av.id}
              type="button"
              onClick={() => onSelect(av.id)}
              title={`${av.name} — ${av.tagline}`}
              className={`group flex flex-col items-center p-1.5 rounded-xl border transition-all cursor-pointer ${
                isSelected
                  ? 'bg-blue-600/25 border-blue-400 scale-105 ring-2 ring-blue-400/50'
                  : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 hover:bg-slate-800/80'
              }`}
            >
              <CuteAvatar
                avatarId={av.id}
                size={42}
                mood={isSelected ? 'excited' : 'idle'}
                className="transition-transform group-hover:scale-110"
              />
              <span className="text-[10px] font-medium text-slate-300 mt-1 truncate max-w-full">
                {av.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
