// Adapters are trusted code shipped with the app. They are registered by app code only, never from card data.
const ID = /^[a-z0-9][a-z0-9._-]{1,63}$/;

export function createAdapterRegistry() {
  const map = new Map();
  return {
    register(a) {
      if (!a || !ID.test(a.id ?? "") || typeof a.run !== "function" || !Array.isArray(a.capabilities)) throw new Error("Adapter needs an id, a capabilities list and a run() function");
      if (map.has(a.id)) throw new Error(`Adapter "${a.id}" is already registered`);
      map.set(a.id, Object.freeze({ id: a.id, capabilities: Object.freeze([...a.capabilities]), run: a.run }));
    },
    has: (id) => map.has(id),
    get: (id) => map.get(id) || null,
  };
}
