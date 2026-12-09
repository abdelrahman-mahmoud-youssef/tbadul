import { siInstagram, siTelegram, siTiktok, siX, siYoutube, type SimpleIcon } from 'simple-icons';
import type { PlatformId } from '@/lib/platforms';

const brands: Record<PlatformId, SimpleIcon> = {
  tiktok: siTiktok,
  instagram: siInstagram,
  telegram: siTelegram,
  youtube: siYoutube,
  x: siX,
};

const blackHex = '000000';

interface PlatformIconProps {
  readonly id: PlatformId;
  readonly muted?: boolean;
  readonly small?: boolean;
}

export function PlatformIcon({ id, muted = false, small = false }: PlatformIconProps) {
  const { path, hex } = brands[id];
  const fill = muted || hex === blackHex ? 'currentColor' : `#${hex}`;
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center ${small ? 'size-9 rounded-full' : 'size-12 rounded-xl'} ${
        muted ? 'bg-muted text-muted-foreground' : 'bg-secondary text-secondary-foreground'
      }`}
    >
      <svg viewBox="0 0 24 24" fill={fill} className={small ? 'size-5' : 'size-6'}>
        <path d={path} />
      </svg>
    </span>
  );
}
