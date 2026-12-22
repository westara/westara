/**
 * Minimal CSS cascade resolver for tests: which value of a property wins on
 * an element, given the real globals.css. Handles @layer order (unlayered >
 * utilities > components > base > theme), specificity, source order,
 * descendant combinators, classes, `:not(.x)` and tag names. Rules with
 * other combinators or pseudo-classes are treated as not matching (hover,
 * focus, ::before never paint the resting glyph). @media / @supports rules
 * are assumed to apply, so a narrow-screen override cannot hide.
 */

export type CascadeRule = {
  selectors: string[];
  decls: Record<string, string>;
  layer: string | null;
  order: number;
};

/** Model of one element: tag plus classes (no ids or attributes needed). */
export type CascadeElement = { tag: string; classes: readonly string[] };

const LAYER_RANK: Record<string, number> = {
  theme: 0,
  base: 1,
  components: 2,
  utilities: 3,
};
const UNLAYERED_RANK = 10;

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function matchBrace(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    const ch = css[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return css.length - 1;
}

function splitSelectors(prelude: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of prelude) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function parseDecls(body: string): Record<string, string> {
  const decls: Record<string, string> = {};
  for (const part of body.split(";")) {
    const at = part.indexOf(":");
    if (at < 0) continue;
    const key = part.slice(0, at).trim();
    if (!key || key.includes("{")) continue;
    decls[key] = part.slice(at + 1).trim();
  }
  return decls;
}

export function parseCascadeRules(rawCss: string): CascadeRule[] {
  const rules: CascadeRule[] = [];
  let order = 0;
  const walk = (css: string, layer: string | null) => {
    let i = 0;
    while (i < css.length) {
      const open = css.indexOf("{", i);
      if (open < 0) return;
      const preludeRaw = css.slice(i, open);
      const prelude = (preludeRaw.split(";").at(-1) ?? "").trim();
      const close = matchBrace(css, open);
      const body = css.slice(open + 1, close);
      if (prelude.startsWith("@layer")) {
        walk(body, prelude.replace("@layer", "").trim() || layer);
      } else if (/^@(media|supports|container)\b/.test(prelude)) {
        walk(body, layer);
      } else if (prelude.startsWith("@")) {
        // @keyframes, @font-face, @property, @theme: no element rules.
      } else if (prelude) {
        const flat = body.includes("{")
          ? body.replace(/[^;{}]*\{[^{}]*\}/g, "")
          : body;
        rules.push({
          selectors: splitSelectors(prelude),
          decls: parseDecls(flat),
          layer,
          order: order++,
        });
      }
      i = close + 1;
    }
  };
  walk(stripComments(rawCss), null);
  return rules;
}

type Compound = { tag: string | null; classes: string[]; not: string[] };

function unescapeClass(name: string): string {
  return name.replace(/\\(.)/g, "$1");
}

/** null = selector uses something this resolver does not model. */
function parseCompound(text: string): Compound | null {
  const c: Compound = { tag: null, classes: [], not: [] };
  let rest = text;
  const tag = rest.match(/^([a-zA-Z][\w-]*)/);
  if (tag?.[1]) {
    c.tag = tag[1].toLowerCase();
    rest = rest.slice(tag[1].length);
  }
  while (rest.length) {
    const cls = rest.match(/^\.((?:\\.|[\w-])+)/);
    if (cls?.[1]) {
      c.classes.push(unescapeClass(cls[1]));
      rest = rest.slice(cls[0].length);
      continue;
    }
    const not = rest.match(/^:not\(\.((?:\\.|[\w-])+)\)/);
    if (not?.[1]) {
      c.not.push(unescapeClass(not[1]));
      rest = rest.slice(not[0].length);
      continue;
    }
    return null;
  }
  return c;
}

function compoundMatches(c: Compound, el: CascadeElement): boolean {
  if (c.tag && c.tag !== el.tag) return false;
  if (!c.classes.every((cls) => el.classes.includes(cls))) return false;
  return c.not.every((cls) => !el.classes.includes(cls));
}

function specificity(parts: Compound[]): number {
  let classes = 0;
  let tags = 0;
  for (const p of parts) {
    classes += p.classes.length + p.not.length;
    if (p.tag) tags++;
  }
  return classes * 1000 + tags;
}

/** chain = [root … element]; returns specificity when it matches, else -1. */
export function selectorMatches(
  selector: string,
  chain: readonly CascadeElement[],
): number {
  if (/[>+~]/.test(selector)) return -1;
  const parts: Compound[] = [];
  for (const piece of selector.trim().split(/\s+/)) {
    const c = parseCompound(piece);
    if (!c) return -1;
    parts.push(c);
  }
  const target = chain.at(-1);
  const last = parts.at(-1);
  if (!target || !last || !compoundMatches(last, target)) return -1;
  let ci = chain.length - 2;
  for (let pi = parts.length - 2; pi >= 0; pi--) {
    const part = parts[pi];
    if (!part) return -1;
    while (ci >= 0 && !compoundMatches(part, chain[ci] as CascadeElement)) ci--;
    if (ci < 0) return -1;
    ci--;
  }
  return specificity(parts);
}

/** Winning declared value of `prop` on the last element of `chain`. */
export function resolveDeclared(
  rules: readonly CascadeRule[],
  chain: readonly CascadeElement[],
  prop: string,
): { value: string; rule: CascadeRule; selector: string } | null {
  let best: {
    value: string;
    rule: CascadeRule;
    selector: string;
    key: [number, number, number];
  } | null = null;
  for (const rule of rules) {
    const value = rule.decls[prop];
    if (value == null) continue;
    for (const selector of rule.selectors) {
      const spec = selectorMatches(selector, chain);
      if (spec < 0) continue;
      const important = value.includes("!important") ? 100 : 0;
      const rank =
        (rule.layer == null
          ? UNLAYERED_RANK
          : (LAYER_RANK[rule.layer] ?? UNLAYERED_RANK - 1)) + important;
      const key: [number, number, number] = [rank, spec, rule.order];
      if (
        !best ||
        key[0] > best.key[0] ||
        (key[0] === best.key[0] && key[1] > best.key[1]) ||
        (key[0] === best.key[0] &&
          key[1] === best.key[1] &&
          key[2] > best.key[2])
      ) {
        best = { value, rule, selector, key };
      }
    }
  }
  return best
    ? { value: best.value, rule: best.rule, selector: best.selector }
    : null;
}

/** Product of `opacity` along the chain (opacity is not inherited, it stacks). */
export function effectiveOpacity(
  rules: readonly CascadeRule[],
  chain: readonly CascadeElement[],
): number {
  let product = 1;
  for (let i = 1; i <= chain.length; i++) {
    const hit = resolveDeclared(rules, chain.slice(0, i), "opacity");
    const v = hit ? Number.parseFloat(hit.value) : 1;
    if (Number.isFinite(v)) product *= v;
  }
  return product;
}

/** Ancestor chain of a DOM element, from <html> down, as cascade elements. */
export function cascadeChainOf(el: Element): CascadeElement[] {
  const chain: CascadeElement[] = [];
  for (let n: Element | null = el; n; n = n.parentElement) {
    chain.unshift({
      tag: n.tagName.toLowerCase(),
      classes: [...n.classList],
    });
  }
  return chain;
}
