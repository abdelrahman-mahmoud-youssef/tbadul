export const isCurrent = (
  pathname: string,
  href: string,
  except: readonly string[] = [],
): boolean =>
  (pathname === href || pathname.startsWith(`${href}/`)) &&
  !except.some((other) => pathname === other || pathname.startsWith(`${other}/`));

export const currentOf = <T extends { readonly href: string; readonly except?: readonly string[] }>(
  pathname: string,
  entries: readonly T[],
): T | undefined =>
  entries
    .filter((entry) => isCurrent(pathname, entry.href, entry.except))
    .toSorted((a, b) => b.href.length - a.href.length)[0];
