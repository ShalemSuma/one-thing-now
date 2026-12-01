// Bridge to Capacitor plugins without a bundler. Returns null in a plain browser or in tests.
const g = typeof window === 'undefined' ? {} : window;
const core = g.capacitorExports;
export const isNative = !!(g.Capacitor && g.Capacitor.isNativePlatform && g.Capacitor.isNativePlatform());
const cache = {};
export function plugin(name) {
  if (!isNative || !core) return null;
  if (!cache[name]) cache[name] = core.registerPlugin(name);
  return cache[name];
}
