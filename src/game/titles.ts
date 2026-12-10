export interface PerformanceTitle {
  title: string;
  quip: string;
  tier: number;
}

const TIERS: { minRepsPerSecond: number; title: string; quip: string }[] = [
  { minRepsPerSecond: 3.35, title: 'The 67 Final Boss', quip: 'Scientists are studying your wrists.' },
  { minRepsPerSecond: 2.8, title: 'Peak Brainrot', quip: 'There is no cure. Only more 6-7.' },
  { minRepsPerSecond: 2.0, title: 'Certified Six Sevener', quip: 'The algorithm has accepted you.' },
  { minRepsPerSecond: 1.0, title: 'Professional Brainrotter', quip: 'Solid hands. Questionable life choices.' },
  { minRepsPerSecond: 0, title: '67 Intern', quip: 'Everyone starts somewhere. Usually lower.' },
];

export function performanceTitle(score: number, durationSec: number): PerformanceTitle {
  const rate = durationSec > 0 ? score / durationSec : 0;
  const index = TIERS.findIndex((tier) => rate >= tier.minRepsPerSecond);
  const tier = TIERS[index];
  return { title: tier.title, quip: score === 67 ? 'Exactly 67. You are the meme now.' : tier.quip, tier: TIERS.length - 1 - index };
}
