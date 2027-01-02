import { profile } from "../lib/content";
import { Pix } from "./StardewBits";

/**
 * The four resume blocks — Experience, Projects, Toolbox and Education — as
 * plain content (no outer section or heading), so they can be dropped into
 * the tabbed Resume section on `/portfolio` and into the standalone,
 * printable `/resume` page alike.
 */

const SKILL_ICONS: Record<string, string> = {
  Languages: "bubble",
  Backend: "gear",
  "Retrieval & AI": "gem",
  "Cloud & infra": "cloudIcon",
  Data: "cylinder",
  Foundations: "book",
};

/** Experience: journal quests. */
export function ExperienceBlock() {
  return (
    <ol className="sd-quests">
      {profile.experience.map((job) => (
        <li key={`${job.company}-${job.period}`} className="sd-quest sd-panel">
          <div className="sd-quest__head">
            <span className="sd-quest__star" aria-hidden="true">
              <Pix name="star" />
            </span>
            <div className="sd-quest__titles">
              <h3>{job.role}</h3>
              <p>{job.company}</p>
            </div>
            <div className="sd-quest__tags">
              <span className="sd-chip sd-chip--wood">{job.period}</span>
              <span className="sd-chip">{job.location}</span>
            </div>
          </div>
          <ul className="sd-objectives">
            {job.bullets.map((bullet) => (
              <li key={bullet}>
                <Pix name="sprout" className="sd-objectives__icon" />
                <span>{bullet}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

/** Projects: community-bundle style cards. */
export function ProjectsBlock() {
  return (
    <div className="sd-bundles">
      {profile.projects.map((project) => (
        <article key={project.title} className="sd-bundle sd-panel">
          <div className="sd-bundle__head">
            <h3>
              <Pix name="gem" className="sd-bundle__icon" />
              {project.title}
            </h3>
            <span className="sd-chip sd-chip--wood">{project.period}</span>
          </div>
          <p className="sd-bundle__text">{project.description}</p>
          {project.tags.length > 0 && (
            <ul className="sd-items" aria-label="Built with">
              {project.tags.map((tag) => (
                <li key={tag} className="sd-item">
                  {tag}
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}
    </div>
  );
}

/** Toolbox: skill groups with inventory-item chips. */
export function ToolboxBlock() {
  return (
    <div className="sd-skills">
      {profile.skills.map((group) => (
        <div key={group.label} className="sd-skill sd-panel">
          <h3 className="sd-skill__label">
            <Pix name={SKILL_ICONS[group.label] ?? "star"} className="sd-skill__icon" />
            {group.label}
          </h3>
          <ul className="sd-items">
            {group.items.map((item) => (
              <li key={item} className="sd-item">
                {item}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Education: letters and the achievement note. */
export function EducationBlock() {
  return (
    <>
      <div className="sd-letters">
        {profile.education.map((entry) => (
          <article key={entry.school} className="sd-letter sd-panel">
            <span className="sd-chip sd-chip--wood">{entry.year}</span>
            <h3>
              {entry.credential} · {entry.school}
            </h3>
            <p>
              {entry.location} · {entry.detail}
            </p>
          </article>
        ))}
      </div>
      <p className="sd-achievement">
        <Pix name="medal" className="sd-achievement__icon" />
        <span>
          <strong>Achievement:</strong> {profile.achievements.join(" ")}
        </span>
      </p>
    </>
  );
}
