/** Westara Szene ids. Decorative pictures. A deck states the idea under the picture. */

export const INTRO_SCENE_IDS = [
  "s1",
  "s2",
  "s3",
  "s4",
  "s5",
  "s6",
  "s7",
  "s8",
] as const;

export type IntroSceneId = (typeof INTRO_SCENE_IDS)[number];

export function introSceneFill(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}
