import { features } from "web-features";

// What is newer than "Baseline widely available" and still allowed, because Thilo wants to keep what it does.
// A browser without it must lose no more than that, and there is no other code for these browsers.
export const EXCEPTIONS = [
  // Animations
  "cross-document-view-transitions",
  "details-content",
  "overlay",
  "registered-custom-properties", // Widely available on January 9, 2027.
  "scroll-driven-animations",
  "starting-style", // February 6, 2027
  "transition-behavior", // February 6, 2027
  "view-transitions",
  // The installed app
  "manifest",
  "meta-theme-color",
  "navigation",
  "share",
  // Speed
  "fetch-priority",
  "speculation-rules",
  // Finish
  "accent-color",
  "alt-text-generated-content", // January 9, 2027
  "box-decoration-break",
  "font-metric-overrides",
  "overscroll-behavior",
  "page-breaks", // Only "avoid", which Firefox and Safari lack.
  "print-color-adjust",
  "scrollbar-gutter",
  "scrollbar-width",
  "text-size-adjust",
  "text-wrap-pretty",
  "user-select",
];

// The names in the data of MDN, such as "css.properties.color", of all features that are too new.
export const tooNew = new Set(Object.entries(features).flatMap(([id, feature]) => {
  if (feature.kind !== "feature" || EXCEPTIONS.includes(id)) return [];
  const { baseline, by_compat_key: statusOf } = feature.status;
  return (feature.compat_features ?? []).filter((name) => (statusOf?.[name]?.baseline ?? baseline) !== "high");
}));

const namesOfExceptions = EXCEPTIONS.flatMap((id) => {
  const feature = features[id];
  if (feature?.kind !== "feature") throw new Error(`There is no feature ${id}`);
  return feature.compat_features ?? [];
});

// What follows a prefix, such as "text-wrap.pretty" after "css.properties.".
export const exceptionsIn = (prefix: string): string[] => namesOfExceptions.filter((name) => name.startsWith(prefix)).map((name) => name.slice(prefix.length));
