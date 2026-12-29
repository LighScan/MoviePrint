// @flow
import configureStoreDev from './configureStore.dev';
import configureStoreProd from './configureStore.prod';

type ConfigureStoreFunction = (initialState?: any) => any;

const configureStoreFactory: ConfigureStoreFunction =
  process.env.NODE_ENV === 'production'
    ? configureStoreProd.configureStore
    : configureStoreDev.configureStore;

export const configureStore = configureStoreFactory;


