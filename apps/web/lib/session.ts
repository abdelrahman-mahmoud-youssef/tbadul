import { meResponse, type MeResponse } from '@engagement-exchange/contracts';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ApiRequestError } from './api-error';
import { serverRequest } from './server-api';

export const currentSession = cache(async (): Promise<MeResponse | null> => {
  try {
    return await serverRequest(meResponse, '/me');
  } catch (error) {
    if (error instanceof ApiRequestError && error.error.code === 'unauthorized') return null;
    throw error;
  }
});

export const signedIn = async (): Promise<boolean> => {
  try {
    return (await currentSession()) !== null;
  } catch {
    return false;
  }
};

export const exchangeSession = async (): Promise<MeResponse> => {
  const session = await currentSession();
  if (session?.exchange !== true) notFound();
  return session;
};

export const withdrawalSession = async (): Promise<MeResponse> => {
  const session = await exchangeSession();
  if (!session.features.withdrawals) notFound();
  return session;
};
