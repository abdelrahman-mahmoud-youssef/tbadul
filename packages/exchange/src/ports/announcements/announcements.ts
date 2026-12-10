export interface Announcement {
  readonly id: string;
  readonly body: string;
  readonly link: { readonly url: string; readonly label: string } | null;
  readonly createdAt: number;
}

export interface AnnouncementDraft {
  readonly body: string;
  readonly link: { readonly url: string; readonly label: string } | null;
  readonly createdBy: string;
}

export interface Announcements {
  live(): Promise<Announcement | undefined>;
  shownTo(userId: string): Promise<Announcement | undefined>;
  dismiss(userId: string, id: string, at: number): Promise<boolean>;
  publish(draft: AnnouncementDraft, at: number): Promise<Announcement>;
  retire(at: number): Promise<void>;
}
