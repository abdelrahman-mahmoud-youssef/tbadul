import { randomBytes } from 'node:crypto';
import type { CodeGenerator } from '../ports/telegram-links.ts';

export const randomCodes: CodeGenerator = { next: () => randomBytes(24).toString('base64url') };
