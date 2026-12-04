import { featuresResponse, type Features } from '@engagement-exchange/contracts';
import { serverRequest } from './server-api';

export const publicFeatures = async (): Promise<Features | undefined> => {
  try {
    return (await serverRequest(featuresResponse, '/features')).features;
  } catch {
    return undefined;
  }
};
