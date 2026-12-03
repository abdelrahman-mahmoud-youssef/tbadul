export const platforms = ['tiktok', 'instagram'] as const;

export type Platform = (typeof platforms)[number];
