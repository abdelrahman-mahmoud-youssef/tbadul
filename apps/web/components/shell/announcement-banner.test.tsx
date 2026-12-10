import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AnnouncementBanner } from './announcement-banner';

const announcement = {
  id: '0193b6a2-7c1e-7000-8000-000000000001',
  body: 'صيانة الليلة من 2 لـ 3',
  link: { url: 'https://example.test/notice', label: 'التفاصيل' },
};

describe('AnnouncementBanner', () => {
  it('shows the note with its link and hides it for good once dismissed', async () => {
    const onDismiss = vi.fn(() => Promise.resolve());
    render(
      <AnnouncementBanner
        announcement={announcement}
        copy={{ label: 'إعلان', dismiss: 'اقفل الإعلان' }}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByRole('complementary', { name: 'إعلان' })).toHaveTextContent(
      announcement.body,
    );
    expect(screen.getByRole('link', { name: 'التفاصيل' })).toHaveAttribute(
      'href',
      announcement.link.url,
    );

    await userEvent.click(screen.getByRole('button', { name: 'اقفل الإعلان' }));

    expect(onDismiss).toHaveBeenCalledWith(announcement.id);
    expect(screen.queryByRole('complementary', { name: 'إعلان' })).not.toBeInTheDocument();
  });
});
