import { z } from 'zod';

const link = z.object({
  url: z.url({ protocol: /^https$/ }),
  label: z.string().trim().min(1).max(40),
});

export const announcement = z.object({
  id: z.uuid(),
  body: z.string(),
  link: link.optional(),
});
export type Announcement = z.infer<typeof announcement>;

export const announcementResponse = z.object({ announcement: announcement.nullable() });
export type AnnouncementResponse = z.infer<typeof announcementResponse>;

export const announcementRequest = z.object({
  body: z.string().trim().min(1).max(280),
  link: link.optional(),
});
export type AnnouncementRequest = z.infer<typeof announcementRequest>;

export const announcementIdParam = z.uuid();
