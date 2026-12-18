import axios from 'axios';
import { auth } from './firebase';
import { beginRequest } from './requestLoading';
import { createReadCache } from './readCache';
import { mutationAffects } from './cachePolicy';

const reads = createReadCache();

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api'
});
api.clearReadCache = reads.clear;
api.setReadScope = reads.setScope;

const readKey = (config, uid = auth.currentUser?.uid) => JSON.stringify([
  uid, api.getUri(config),
  Object.entries(axios.AxiosHeaders.from(config.headers).toJSON()).filter(([name]) => name.toLowerCase() !== 'authorization').sort(),
  config.responseType || 'json'
]);
const snapshotConfig = url => ({ url, method: 'get', headers: api.defaults.headers.common });
api.prime = (url, data, uid) => {
  if (auth.currentUser?.uid !== uid) return;
  reads.setScope(uid);
  reads.prime(readKey(snapshotConfig(url), uid), { data: JSON.stringify(data), status: 200, statusText: 'OK', headers: new axios.AxiosHeaders() });
};
api.peek = url => {
  if (!auth.currentUser) return undefined;
  const response = reads.peek(readKey(snapshotConfig(url)));
  if (!response) return undefined;
  return typeof response.data === 'string' ? JSON.parse(response.data) : structuredClone(response.data);
};

api.interceptors.request.use(async config => {
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (auth.currentUser?.uid !== user?.uid) throw new axios.CanceledError('Session changed');
  reads.setScope(user?.uid || null);
  const adapter = axios.getAdapter(config.adapter || api.defaults.adapter, config);
  config.adapter = async requestConfig => {
    const method = (requestConfig.method || 'get').toLowerCase();
    const isAuth = /^\/?auth(?:\/|$)/.test(requestConfig.url || '');
    const isWrite = !['get', 'head', 'options'].includes(method) && !isAuth;
    const finishMutation = isWrite ? reads.beginMutation(key => mutationAffects(requestConfig.url, key)) : () => {};
    const load = async () => {
      const hasSnapshot = method === 'get' && reads.peek(readKey(requestConfig, user?.uid));
      const foreground = requestConfig.showLoader === true || (requestConfig.showLoader !== false && !isWrite && !hasSnapshot);
      const finish = foreground ? beginRequest() : () => {};
      try { return await adapter(requestConfig); }
      finally { finish(); }
    };
    try {
      const canReuse = user && method === 'get' && !isAuth && requestConfig.cache !== false
        && !requestConfig.signal && !requestConfig.cancelToken
        && (!requestConfig.responseType || requestConfig.responseType === 'json');
      const key = readKey(requestConfig, user?.uid);
      const response = canReuse ? await reads.read(key, load) : await load();
      // Axios transforms the adapter response in place. Each consumer gets its
      // own response wrapper so reusing a raw response never changes the cache.
      return { ...response, config: requestConfig };
    } finally { finishMutation(); }
  };
  return config;
});

export default api;
