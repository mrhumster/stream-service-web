/**
 * Loads a Moveset UI control script from /moveset-ui/<name>.js.
 *
 * The library ships plain scripts (not ES modules) that register custom
 * elements, so they cannot be imported through the bundler. Each file is
 * loaded at most once and only when a control is actually rendered.
 */
const pending = new Map<string, Promise<void>>();

export function loadMovesetScript(name: "publish"): Promise<void> {
  const loaded = pending.get(name);
  if (loaded) return loaded;

  const promise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-moveset="${name}"]`,
    );
    if (existing) {
      resolve();
      return;
    }

    const script = document.createElement("script");
    script.src = `/moveset-ui/${name}.js`;
    script.async = true;
    script.dataset.moveset = name;
    script.onload = () => resolve();
    script.onerror = () => {
      pending.delete(name);
      script.remove();
      reject(new Error(`Failed to load Moveset UI script: ${name}`));
    };
    document.head.appendChild(script);
  });

  pending.set(name, promise);
  return promise;
}
