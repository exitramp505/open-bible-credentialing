export type PathwayContentBlockLike = {
  id: string;
  blockType: "heading" | "paragraph" | "image" | "video" | "file" | "link" | "callout" | "checklist" | "acknowledgement";
  content: Record<string, unknown>;
};

function asText(value: unknown) {
  return String(value || "");
}

export function PathwayContentBlockView({ block }: { block: PathwayContentBlockLike }) {
  const content = block.content || {};

  if (block.blockType === "heading") {
    return <h2 className="pathway-content-heading">{asText(content.text)}</h2>;
  }

  if (block.blockType === "paragraph") {
    return <p className="pathway-content-paragraph">{asText(content.text)}</p>;
  }

  if (block.blockType === "image") {
    const url = asText(content.url);
    if (!url) return null;
    return (
      <figure className="pathway-content-media">
        <img src={url} alt={asText(content.alt)} />
        {content.alt ? <figcaption>{asText(content.alt)}</figcaption> : null}
      </figure>
    );
  }

  if (block.blockType === "video") {
    const url = asText(content.url);
    if (!url) return null;
    const direct = /\.(mp4|webm|ogg)(\?.*)?$/i.test(url);
    return (
      <div className="pathway-content-media">
        {direct ? (
          <video controls preload="metadata" src={url} />
        ) : (
          <a className="btn btn-secondary" href={url} target="_blank" rel="noreferrer">
            {asText(content.label) || "Watch video"}
          </a>
        )}
        {direct && content.label ? <p className="muted">{asText(content.label)}</p> : null}
      </div>
    );
  }

  if (block.blockType === "file" || block.blockType === "link") {
    const url = asText(content.url);
    if (!url) return null;
    return (
      <p className="pathway-content-link">
        <a className="btn btn-secondary" href={url} target="_blank" rel="noreferrer">
          {asText(content.label) || (block.blockType === "file" ? "Open file" : "Open link")}
        </a>
      </p>
    );
  }

  if (block.blockType === "callout") {
    return (
      <aside className="pathway-content-callout">
        {content.title ? <strong>{asText(content.title)}</strong> : null}
        <p>{asText(content.text)}</p>
      </aside>
    );
  }

  if (block.blockType === "checklist") {
    const items = Array.isArray(content.items) ? content.items.map(String) : [];
    return (
      <ul className="pathway-content-checklist">
        {items.map((item, index) => <li key={index}>{item}</li>)}
      </ul>
    );
  }

  if (block.blockType === "acknowledgement") {
    return (
      <aside className="pathway-content-acknowledgement">
        <p>{asText(content.text) || "I have reviewed this material."}</p>
      </aside>
    );
  }

  return null;
}

export default function PathwayContentBlocks({ blocks }: { blocks: PathwayContentBlockLike[] }) {
  return <>{blocks.map((block) => <PathwayContentBlockView key={block.id} block={block} />)}</>;
}
