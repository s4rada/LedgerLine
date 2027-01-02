export interface BankCardTheme {
  id: string;
  background: string;
  shadow: string;
  /** True when the card surface is bright and needs dark ink for WCAG contrast */
  isLight?: boolean;
  /** Accent line/bar color inside the card */
  barColor?: string;
}

interface BankRule {
  id: string;
  patterns: string[];
  background: string;
  shadowRgb: string;
  isLight?: boolean;
  barColor?: string;
}

const BANK_RULES: BankRule[] = [
  // Philippine Digital & Traditional Banks
  {
    id: 'gcash',
    patterns: ['gcash', 'g-cash'],
    background:
      'radial-gradient(90% 85% at 88% 8%, rgba(125,211,252,0.5) 0%, transparent 56%), linear-gradient(135deg, #1E90FF 0%, #007DFE 48%, #0052CC 100%)',
    shadowRgb: '0, 125, 254',
  },
  {
    id: 'maya',
    patterns: ['maya', 'paymaya'],
    background:
      'radial-gradient(85% 80% at 90% 10%, rgba(52,255,152,0.42) 0%, transparent 54%), linear-gradient(135deg, #142A22 0%, #0A1914 55%, #06110D 100%)',
    shadowRgb: '16, 185, 129',
    barColor: '#2AF598',
  },
  {
    id: 'gotyme',
    patterns: ['gotyme', 'go tyme', 'tyme'],
    background:
      'radial-gradient(90% 85% at 88% 6%, rgba(165,243,252,0.5) 0%, transparent 55%), linear-gradient(135deg, #00E5FF 0%, #00B8D4 50%, #007C91 100%)',
    shadowRgb: '0, 184, 212',
  },
  {
    id: 'seabank',
    patterns: ['seabank', 'sea bank', 'shopeepay', 'shopee'],
    background:
      'radial-gradient(90% 85% at 90% 10%, rgba(255,205,158,0.45) 0%, transparent 55%), linear-gradient(135deg, #FF7A2F 0%, #EE4D2D 50%, #C8281A 100%)',
    shadowRgb: '238, 77, 45',
  },
  {
    id: 'maribank',
    patterns: ['maribank', 'mari bank'],
    background:
      'radial-gradient(90% 85% at 88% 12%, rgba(255,168,140,0.42) 0%, transparent 55%), linear-gradient(135deg, #FF5A36 0%, #E62E2D 52%, #A61717 100%)',
    shadowRgb: '230, 46, 45',
  },
  {
    id: 'tonik',
    patterns: ['tonik'],
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(240,171,252,0.45) 0%, transparent 56%), linear-gradient(135deg, #A855F7 0%, #7C3AED 48%, #4C1D95 100%)',
    shadowRgb: '124, 58, 237',
  },
  {
    id: 'unionbank',
    patterns: ['unionbank', 'union bank', 'ubp'],
    background:
      'radial-gradient(90% 85% at 90% 8%, rgba(254,215,102,0.48) 0%, transparent 55%), linear-gradient(135deg, #FF8A00 0%, #FF5500 50%, #D93800 100%)',
    shadowRgb: '255, 85, 0',
  },
  {
    id: 'bdo',
    patterns: ['bdo', 'banco de oro'],
    background:
      'radial-gradient(75% 70% at 92% 10%, rgba(255,213,0,0.46) 0%, transparent 52%), linear-gradient(135deg, #0057B8 0%, #0038A8 54%, #001F6B 100%)',
    shadowRgb: '0, 56, 168',
    barColor: '#FFD500',
  },
  {
    id: 'bpi',
    patterns: ['bpi', 'bank of the philippine'],
    background:
      'radial-gradient(88% 82% at 90% 10%, rgba(255,158,158,0.34) 0%, transparent 55%), linear-gradient(135deg, #C8102E 0%, #A10B22 54%, #6D0616 100%)',
    shadowRgb: '177, 17, 22',
    barColor: '#FDE047',
  },
  {
    id: 'metrobank',
    patterns: ['metrobank', 'metro bank'],
    background:
      'radial-gradient(88% 82% at 88% 12%, rgba(96,165,250,0.45) 0%, transparent 56%), linear-gradient(135deg, #1D4ED8 0%, #0B2D78 55%, #071948 100%)',
    shadowRgb: '29, 78, 216',
  },
  {
    id: 'securitybank',
    patterns: ['security bank', 'securitybank', 'sbc'],
    background:
      'radial-gradient(88% 82% at 90% 10%, rgba(94,234,212,0.4) 0%, transparent 56%), linear-gradient(135deg, #00A88F 0%, #006E6D 52%, #003B4A 100%)',
    shadowRgb: '0, 168, 143',
  },
  {
    id: 'rcbc',
    patterns: ['rcbc', 'rizal commercial'],
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(103,232,249,0.42) 0%, transparent 56%), linear-gradient(135deg, #0284C7 0%, #005AA7 52%, #003066 100%)',
    shadowRgb: '2, 132, 199',
  },
  {
    id: 'landbank',
    patterns: ['landbank', 'land bank'],
    background:
      'radial-gradient(88% 80% at 88% 10%, rgba(134,239,172,0.44) 0%, transparent 55%), linear-gradient(135deg, #16A34A 0%, #0E7A38 54%, #064E23 100%)',
    shadowRgb: '22, 163, 74',
  },
  {
    id: 'pnb',
    patterns: ['pnb', 'philippine national'],
    background:
      'radial-gradient(80% 75% at 92% 10%, rgba(250,204,21,0.44) 0%, transparent 52%), linear-gradient(135deg, #1E3A8A 0%, #172554 56%, #0B1536 100%)',
    shadowRgb: '30, 58, 138',
    barColor: '#FACC15',
  },
  {
    id: 'chinabank',
    patterns: ['chinabank', 'china bank'],
    background:
      'radial-gradient(88% 82% at 90% 10%, rgba(255,145,145,0.36) 0%, transparent 55%), linear-gradient(135deg, #DC2626 0%, #991B1B 55%, #5C0E0E 100%)',
    shadowRgb: '220, 38, 38',
  },
  {
    id: 'eastwest',
    patterns: ['eastwest', 'east west'],
    background:
      'radial-gradient(88% 82% at 90% 10%, rgba(196,181,253,0.42) 0%, transparent 56%), linear-gradient(135deg, #6366F1 0%, #4338CA 54%, #2E1065 100%)',
    shadowRgb: '99, 102, 241',
  },
  {
    id: 'grabpay',
    patterns: ['grab', 'grabpay'],
    background:
      'radial-gradient(88% 85% at 88% 10%, rgba(134,239,172,0.48) 0%, transparent 54%), linear-gradient(135deg, #00D26A 0%, #00B14F 52%, #007A35 100%)',
    shadowRgb: '0, 177, 79',
  },
  {
    id: 'cimb',
    patterns: ['cimb'],
    background:
      'radial-gradient(88% 82% at 90% 10%, rgba(252,165,165,0.4) 0%, transparent 56%), linear-gradient(135deg, #EC1C24 0%, #B80E16 54%, #7A070C 100%)',
    shadowRgb: '236, 28, 36',
  },

  // US & Global Banks / Cards
  {
    id: 'apple',
    patterns: ['apple card', 'apple pay', 'apple'],
    background:
      'radial-gradient(85% 80% at 88% 12%, rgba(255,220,196,0.52) 0%, transparent 56%), radial-gradient(75% 75% at 15% 90%, rgba(196,225,255,0.5) 0%, transparent 60%), linear-gradient(142deg, #FFFFFF 0%, #ECEEF2 52%, #DFE3EA 100%)',
    shadowRgb: '100, 116, 139',
    isLight: true,
    barColor: '#111827',
  },
  {
    id: 'wise',
    patterns: ['wise', 'transferwise'],
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(255,255,255,0.45) 0%, transparent 56%), linear-gradient(135deg, #B9F87C 0%, #9FE870 54%, #7AD14B 100%)',
    shadowRgb: '122, 209, 75',
    isLight: true,
    barColor: '#163300',
  },
  {
    id: 'monzo',
    patterns: ['monzo'],
    background:
      'radial-gradient(90% 85% at 90% 10%, rgba(255,190,175,0.45) 0%, transparent 55%), linear-gradient(135deg, #FF6B5E 0%, #FF4D4D 52%, #D62839 100%)',
    shadowRgb: '255, 77, 77',
  },
  {
    id: 'revolut',
    patterns: ['revolut'],
    background:
      'radial-gradient(90% 85% at 88% 8%, rgba(244,114,182,0.52) 0%, transparent 55%), linear-gradient(135deg, #4F46E5 0%, #2563EB 52%, #0F172A 100%)',
    shadowRgb: '79, 70, 229',
  },
  {
    id: 'nubank',
    patterns: ['nubank', 'nu '],
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(216,180,254,0.48) 0%, transparent 56%), linear-gradient(135deg, #A855F7 0%, #820AD1 52%, #4A0485 100%)',
    shadowRgb: '130, 10, 209',
  },
  {
    id: 'cashapp',
    patterns: ['cash app', 'cashapp'],
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(187,247,208,0.45) 0%, transparent 55%), linear-gradient(135deg, #00E65A 0%, #00C848 52%, #008A32 100%)',
    shadowRgb: '0, 200, 72',
  },
  {
    id: 'paypal',
    patterns: ['paypal'],
    background:
      'radial-gradient(90% 85% at 88% 8%, rgba(56,189,248,0.52) 0%, transparent 55%), linear-gradient(135deg, #009CDE 0%, #00457C 54%, #002752 100%)',
    shadowRgb: '0, 112, 186',
  },
  {
    id: 'chase',
    patterns: ['chase', 'sapphire', 'jp morgan', 'jpmorgan'],
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(96,165,250,0.48) 0%, transparent 55%), linear-gradient(135deg, #1E63E9 0%, #1144B8 52%, #082366 100%)',
    shadowRgb: '17, 68, 184',
  },
  {
    id: 'amex_gold',
    patterns: ['amex gold', 'american express gold'],
    background:
      'radial-gradient(88% 85% at 90% 10%, rgba(254,243,199,0.58) 0%, transparent 54%), linear-gradient(135deg, #EAB308 0%, #CA8A04 52%, #854D0E 100%)',
    shadowRgb: '202, 138, 4',
  },
  {
    id: 'amex',
    patterns: ['amex', 'american express'],
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(125,211,252,0.48) 0%, transparent 56%), linear-gradient(135deg, #007BC1 0%, #005FA3 52%, #003A6B 100%)',
    shadowRgb: '0, 123, 193',
  },
  {
    id: 'citi',
    patterns: ['citi', 'citibank'],
    background:
      'radial-gradient(75% 70% at 88% 8%, rgba(239,68,68,0.42) 0%, transparent 52%), linear-gradient(135deg, #0080D1 0%, #00468C 54%, #002759 100%)',
    shadowRgb: '0, 70, 140',
  },
  {
    id: 'bofa',
    patterns: ['bank of america', 'bofa'],
    background:
      'radial-gradient(85% 80% at 90% 10%, rgba(96,165,250,0.42) 0%, transparent 55%), linear-gradient(135deg, #E31837 0%, #B8112B 52%, #012169 100%)',
    shadowRgb: '227, 24, 55',
  },
  {
    id: 'wellsfargo',
    patterns: ['wells fargo', 'wellsfargo'],
    background:
      'radial-gradient(82% 76% at 92% 10%, rgba(250,204,21,0.48) 0%, transparent 52%), linear-gradient(135deg, #D71E28 0%, #A9141C 55%, #6F0A10 100%)',
    shadowRgb: '215, 30, 40',
    barColor: '#FACC15',
  },
  {
    id: 'capitalone',
    patterns: ['capital one', 'capitalone', 'venture'],
    background:
      'radial-gradient(88% 82% at 90% 10%, rgba(248,113,113,0.42) 0%, transparent 54%), linear-gradient(135deg, #0066A1 0%, #004977 52%, #002A4A 100%)',
    shadowRgb: '0, 73, 119',
  },
  {
    id: 'hsbc',
    patterns: ['hsbc'],
    background:
      'radial-gradient(85% 80% at 92% 10%, rgba(252,165,165,0.44) 0%, transparent 52%), linear-gradient(135deg, #EC1C24 0%, #B80F17 50%, #1F1F24 100%)',
    shadowRgb: '219, 0, 17',
  },
  {
    id: 'barclays',
    patterns: ['barclays'],
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(125,211,252,0.5) 0%, transparent 55%), linear-gradient(135deg, #00AEEF 0%, #0077B6 54%, #004775 100%)',
    shadowRgb: '0, 174, 239',
  },
  {
    id: 'dbs',
    patterns: ['dbs', 'posb'],
    background:
      'radial-gradient(88% 82% at 90% 10%, rgba(252,165,165,0.44) 0%, transparent 55%), linear-gradient(135deg, #EF4444 0%, #C81E1E 54%, #7F1D1D 100%)',
    shadowRgb: '239, 68, 68',
  },
  {
    id: 'ocbc',
    patterns: ['ocbc'],
    background:
      'radial-gradient(88% 82% at 90% 10%, rgba(253,164,175,0.42) 0%, transparent 55%), linear-gradient(135deg, #E11D48 0%, #BE123C 54%, #881337 100%)',
    shadowRgb: '225, 29, 72',
  },
  {
    id: 'uob',
    patterns: ['uob'],
    background:
      'radial-gradient(88% 82% at 90% 10%, rgba(147,197,253,0.44) 0%, transparent 55%), linear-gradient(135deg, #2563EB 0%, #0B3A82 54%, #051F4A 100%)',
    shadowRgb: '37, 99, 235',
  },
  {
    id: 'standardchartered',
    patterns: ['standard chartered', 'scb'],
    background:
      'radial-gradient(88% 82% at 90% 10%, rgba(74,222,128,0.48) 0%, transparent 54%), linear-gradient(135deg, #0072CE 0%, #004E98 52%, #047857 100%)',
    shadowRgb: '0, 114, 206',
  },
  {
    id: 'santander',
    patterns: ['santander'],
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(255,175,175,0.42) 0%, transparent 55%), linear-gradient(135deg, #FF2A2A 0%, #EC0000 52%, #A60000 100%)',
    shadowRgb: '236, 0, 0',
  },
  {
    id: 'discover',
    patterns: ['discover'],
    background:
      'radial-gradient(90% 85% at 90% 10%, rgba(254,215,170,0.48) 0%, transparent 54%), linear-gradient(135deg, #FF7A18 0%, #F95700 50%, #1F2937 100%)',
    shadowRgb: '249, 87, 0',
  },
  {
    id: 'venmo',
    patterns: ['venmo'],
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(125,211,252,0.52) 0%, transparent 55%), linear-gradient(135deg, #00A8FF 0%, #008CFF 52%, #005BB5 100%)',
    shadowRgb: '0, 140, 255',
  },
  {
    id: 'robinhood',
    patterns: ['robinhood'],
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(134,239,172,0.48) 0%, transparent 55%), linear-gradient(135deg, #00E640 0%, #00C805 52%, #007A03 100%)',
    shadowRgb: '0, 200, 5',
  },
  {
    id: 'binance',
    patterns: ['binance'],
    background:
      'radial-gradient(88% 82% at 90% 10%, rgba(253,224,71,0.5) 0%, transparent 54%), linear-gradient(135deg, #F5B800 0%, #D99500 45%, #181A20 100%)',
    shadowRgb: '240, 185, 11',
    barColor: '#FCD535',
  },
];

// High-chroma fallback palette for unrecognized banks so every card pops vibrantly
const VIBRANT_FALLBACKS: Array<{ background: string; shadowRgb: string }> = [
  {
    background:
      'radial-gradient(90% 85% at 90% 10%, rgba(254,215,102,0.45) 0%, transparent 56%), linear-gradient(135deg, #FF7A24 0%, #FF5500 50%, #C82D00 100%)',
    shadowRgb: '255, 85, 0',
  },
  {
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(125,211,252,0.48) 0%, transparent 56%), linear-gradient(135deg, #3B82F6 0%, #1D4ED8 52%, #1E1B4B 100%)',
    shadowRgb: '59, 130, 246',
  },
  {
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(244,114,182,0.48) 0%, transparent 56%), linear-gradient(135deg, #EC4899 0%, #C026D3 52%, #581C87 100%)',
    shadowRgb: '219, 39, 119',
  },
  {
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(110,231,183,0.48) 0%, transparent 56%), linear-gradient(135deg, #10B981 0%, #059669 52%, #064E3B 100%)',
    shadowRgb: '16, 185, 129',
  },
  {
    background:
      'radial-gradient(90% 85% at 88% 10%, rgba(103,232,249,0.48) 0%, transparent 56%), linear-gradient(135deg, #06B6D4 0%, #0284C7 52%, #0C4A6E 100%)',
    shadowRgb: '6, 182, 212',
  },
];

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const normalized = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return null;
  return {
    r: parseInt(normalized.slice(0, 2), 16),
    g: parseInt(normalized.slice(2, 4), 16),
    b: parseInt(normalized.slice(4, 6), 16),
  };
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

export function resolveBankCardTheme(
  institution?: string | null,
  accountName?: string | null,
  fallbackColor?: string | null,
  seedId?: string | null,
): BankCardTheme {
  const haystack = `${institution ?? ''} ${accountName ?? ''}`.trim().toLowerCase();

  if (haystack) {
    for (const rule of BANK_RULES) {
      if (rule.patterns.some((p) => haystack.includes(p))) {
        return {
          id: rule.id,
          background: rule.background,
          shadow: `0 22px 42px -18px rgba(${rule.shadowRgb}, 0.58), 0 6px 16px -8px rgba(15, 23, 42, 0.28)`,
          isLight: rule.isLight,
          barColor: rule.barColor,
        };
      }
    }
  }

  // Boost saturation of user-picked account color so every card looks vivid and unmistakable
  const rgb = fallbackColor ? hexToRgb(fallbackColor) : null;
  if (rgb) {
    const [h, s] = rgbToHsl(rgb.r, rgb.g, rgb.b);
    if (s >= 18) {
      const vividS = Math.max(76, Math.min(96, s + 22));
      const hShift = (h + 18) % 360;
      const hDeep = (h + 348) % 360;
      return {
        id: 'custom-vibrant',
        background: `radial-gradient(90% 85% at 90% 8%, hsla(${hShift}, 95%, 74%, 0.45) 0%, transparent 56%), linear-gradient(135deg, hsl(${hShift}, ${vividS}%, 56%) 0%, hsl(${h}, ${vividS}%, 45%) 52%, hsl(${hDeep}, ${Math.min(92, vividS)}%, 27%) 100%)`,
        shadow: `0 22px 42px -18px hsla(${h}, ${vividS}%, 45%, 0.56), 0 6px 16px -8px rgba(15, 23, 42, 0.28)`,
      };
    }
  }

  // Deterministic vibrant fallback based on account id/name
  const key = seedId || haystack || 'ledgerline';
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  const picked = VIBRANT_FALLBACKS[hash % VIBRANT_FALLBACKS.length];
  return {
    id: 'fallback',
    background: picked.background,
    shadow: `0 22px 42px -18px rgba(${picked.shadowRgb}, 0.56), 0 6px 16px -8px rgba(15, 23, 42, 0.28)`,
  };
}

export function getInstitutionMonogram(account: { institution?: string | null; name?: string | null }): string {
  const source = (account.institution || account.name || 'M').trim();
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function extractSwatchColor(background: string, fallback: string): string {
  const hexes = background.match(/#[0-9a-fA-F]{6}/g);
  if (hexes && hexes.length >= 2) return hexes[1];
  if (hexes && hexes.length === 1) return hexes[0];
  return fallback || '#FF5500';
}

export function deriveCardSuffix(id: string): string {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return String(hash % 10000).padStart(4, '0');
}

