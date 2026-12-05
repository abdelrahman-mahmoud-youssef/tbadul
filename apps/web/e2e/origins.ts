const offset = Number(process.env['E2E_PORT_BASE'] ?? '100');

export const webOrigin = `http://localhost:${String(3000 + offset)}`;
export const apiOrigin = `http://127.0.0.1:${String(4000 + offset)}`;
export const controlOrigin = `http://127.0.0.1:${String(4001 + offset)}`;
