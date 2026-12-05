export const platforms = ['tiktok', 'instagram', 'telegram'] as const;

export type Platform = (typeof platforms)[number];
