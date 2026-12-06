export const platforms = ['tiktok', 'instagram', 'telegram', 'youtube'] as const;

export type Platform = (typeof platforms)[number];
