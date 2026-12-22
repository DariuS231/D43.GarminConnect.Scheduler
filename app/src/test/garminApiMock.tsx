import * as React from 'react';
import { vi } from 'vitest';
import { GarminApiContext, IGarminApiContext } from '../providers/garminApi';

export const createGarminApiMock = (isLocalHost = false) => {
  const actions = {
    get: vi.fn(),
    post: vi.fn(),
    remove: vi.fn(),
    wait: vi.fn().mockResolvedValue(undefined)
  };
  const value = { state: { isLocalHost }, actions } as unknown as IGarminApiContext;
  const Wrapper = ({ children }: React.PropsWithChildren<unknown>): JSX.Element => (
    <GarminApiContext.Provider value={value}>{children}</GarminApiContext.Provider>
  );
  return { actions, Wrapper };
};
