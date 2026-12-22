/** Dynamic import lives here (not in client components) for React Compiler. */
export async function loadHtml2Canvas() {
  const mod = await import("html2canvas-pro");
  return mod.default;
}
