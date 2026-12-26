import {
  formatThoughtDate,
  type Thought,
  type ThoughtBlock,
} from "../lib/thoughts";
import ThoughtsLandscape from "./ThoughtsLandscape";

interface ThoughtsReaderProps {
  thought: Thought;
  onBack: () => void;
  /** True when rendered inside the People-room overlay. */
  isOverlay: boolean;
}

function renderBlock(block: ThoughtBlock, index: number) {
  switch (block.type) {
    case "heading":
      return (
        <h2 key={index} className="thoughts-h3">
          {block.text}
        </h2>
      );
    case "quote":
      return (
        <blockquote key={index} className="thoughts-quote">
          <p>“{block.text}”</p>
          {block.cite && <footer>— {block.cite}</footer>}
        </blockquote>
      );
    case "list":
      return (
        <ul key={index} className="thoughts-list">
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      );
    default:
      return (
        <p
          key={index}
          className={`thoughts-p${index === 0 ? " thoughts-p--first" : ""}`}
        >
          {block.text}
        </p>
      );
  }
}

/** Reading view for a single thought, with a short sunrise banner. */
export default function ThoughtsReader({
  thought,
  onBack,
  isOverlay,
}: ThoughtsReaderProps) {
  return (
    <article className="thoughts-reader" aria-labelledby="thoughts-article-title">
      <div className="thoughts-reader-banner" aria-hidden="true">
        <ThoughtsLandscape variant="banner" />
        <div className="thoughts-reader-banner-fade" />
      </div>

      <div className="thoughts-reader-sheet">
        <div className="thoughts-reader-inner">
          <button type="button" onClick={onBack} className="thoughts-back-link">
            <span aria-hidden="true">←</span> All notes
          </button>

          <div className="thoughts-tag-row">
            {thought.tags.map((tag) => (
              <span key={tag} className="thoughts-tag">
                {tag}
              </span>
            ))}
          </div>

          <h1 id="thoughts-article-title" className="thoughts-article-title">
            {thought.title}
          </h1>
          <p className="thoughts-article-lede">{thought.excerpt}</p>

          <div className="thoughts-article-meta">
            <span>{formatThoughtDate(thought.date)}</span>
            <span aria-hidden="true">·</span>
            <span>{thought.readMinutes} min read</span>
            {isOverlay && (
              <>
                <span aria-hidden="true">·</span>
                <span>Field notes</span>
              </>
            )}
          </div>

          <div className="thoughts-ridge-divider" aria-hidden="true">
            <svg viewBox="0 0 180 26" focusable="false" aria-hidden="true">
              <path
                d="M2 22 L38 12 L62 18 L88 5 L112 17 L134 11 L178 22"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="88" cy="5" r="3.2" fill="#f2b67d" />
            </svg>
          </div>

          <div className="thoughts-prose">
            {thought.body.map((block, index) => renderBlock(block, index))}
          </div>

          <footer className="thoughts-article-footer">
            <button type="button" onClick={onBack} className="thoughts-button">
              <span aria-hidden="true">←</span> Back to all notes
            </button>
            <p className="thoughts-footer-signoff">
              Tended on {formatThoughtDate(thought.date)} · Mainak Dey
            </p>
          </footer>
        </div>
      </div>
    </article>
  );
}
