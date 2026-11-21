import { levelLabel } from "../state/progress";

/** Five small pips: filled up to the rating. Quiet when unrated. */
export function ProgressDots({ rating }: { rating: number | undefined }) {
  return (
    <span className={`pips${rating === 5 ? " is-mastered" : ""}`} title={levelLabel(rating)} aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={rating && i <= rating ? "on" : ""} />
      ))}
    </span>
  );
}
