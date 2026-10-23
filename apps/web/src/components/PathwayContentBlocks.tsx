export type PathwayContentBlockLike = {
  id: string;
  blockType: "heading" | "paragraph" | "image" | "video" | "file" | "link" | "callout" | "checklist" | "acknowledgement";
  content: Record<string, unknown>;
};

function asText(value: unknown) {
  return String(value || "");
}

function videoEmbedUrl(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");

    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
    }

    if (host === "youtube.com" || host === "m.youtube.com") {
      if (url.pathname === "/watch") {
        const id = url.searchParams.get("v");
        return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
      }
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts[0] === "embed" || parts[0] === "shorts") {
        const id = parts[1];
        return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
      }
    }

    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const parts = url.pathname.split("/").filter(Boolean);
      const id = host === "player.vimeo.com" && parts[0] === "video" ? parts[1] : parts[0];
      const privateHash = host === "player.vimeo.com" && parts[0] === "video" ? url.searchParams.get("h") : parts[1];
      if (!id || !/^\d+$/.test(id)) return null;
      const embed = new URL(`https://player.vimeo.com/video/${id}`);
      if (privateHash && /^[a-zA-Z0-9]+$/.test(privateHash)) embed.searchParams.set("h", privateHash);
      return embed.toString();
    }
  } catch {
    return null;
  }
  return null;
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
    const embed = direct ? null : videoEmbedUrl(url);
    const label = asText(content.label) || "Pathway video";
    return (
      <div className="pathway-content-media">
        {direct ? (
          <video controls preload="metadata" src={url} />
        ) : embed ? (
          <div className="pathway-content-video-frame">
            <iframe
              src={embed}
              title={label}
              loading="lazy"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          </div>
        ) : (
          <a className="btn btn-secondary" href={url} target="_blank" rel="noreferrer">
            {asText(content.label) || "Watch video"}
          </a>
        )}
        {(direct || embed) && content.label ? <p className="muted">{asText(content.label)}</p> : null}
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
    // The meaningful action is the Complete & Continue control at page end.
    // Introductory filler ("I am ready to begin…") is not a form response;
    // do not show it as a second, noninteractive card.
    return null;
  }

  return null;
}

export default function PathwayContentBlocks({ blocks }: { blocks: PathwayContentBlockLike[] }) {
  return <>{blocks.map((block) => <PathwayContentBlockView key={block.id} block={block} />)}</>;
}
