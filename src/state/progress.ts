/** Proficiency levels and the progress filters built on them. */

export const LEVELS = [
  { value: 1, label: "Brand new" },
  { value: 2, label: "Learning" },
  { value: 3, label: "Getting there" },
  { value: 4, label: "Comfortable" },
  { value: 5, label: "Mastered" },
] as const;

export function levelLabel(rating: number | undefined): string {
  if (!rating) return "Not rated yet";
  return LEVELS[rating - 1]?.label ?? "Not rated yet";
}

export type ProgressFilter = "all" | "new" | "learning" | "comfortable" | "mastered" | "favorites" | "recent";

export const PROGRESS_FILTERS: { id: ProgressFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "new", label: "Not learned" },
  { id: "learning", label: "Learning" },
  { id: "comfortable", label: "Comfortable" },
  { id: "mastered", label: "Mastered" },
  { id: "favorites", label: "Favorites" },
  { id: "recent", label: "Recent" },
];

/** Does a chord with this rating (undefined = unrated) pass the filter? */
export function matchesProgress(
  filter: ProgressFilter,
  rating: number | undefined,
  isFavorite: boolean,
  isRecent: boolean,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "new":
      return !rating || rating === 1;
    case "learning":
      return rating === 2 || rating === 3;
    case "comfortable":
      return rating === 4;
    case "mastered":
      return rating === 5;
    case "favorites":
      return isFavorite;
    case "recent":
      return isRecent;
  }
}
