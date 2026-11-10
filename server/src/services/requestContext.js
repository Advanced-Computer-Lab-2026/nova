import { AsyncLocalStorage } from 'node:async_hooks';

const requestStorage = new AsyncLocalStorage();

export function requestContext(req, res, next) {
  requestStorage.run({ actor: null }, next);
}

export function setCurrentActor(user) {
  const store = requestStorage.getStore();
  if (store) store.actor = user;
}

export function getCurrentActor() {
  return requestStorage.getStore()?.actor || null;
}
