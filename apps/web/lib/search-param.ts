export type SearchParam = string | string[] | undefined;

export const single = (value: SearchParam): string | undefined =>
  Array.isArray(value) ? value[0] : value;
