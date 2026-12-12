type PostPhotoProps = {
  url: string;
  /** `card` fills the width at 4:3 (approval page); `thumb` is a fixed square for list rows. */
  variant: "card" | "thumb";
};

/**
 * A post's photo. Server component with a reserved box (aspect ratio / fixed
 * size) so a slow image never shifts the layout. Plain `<img>` because the URL
 * can be any https host the owner pasted, which `next/image` cannot allow-list.
 */
export function PostPhoto({ url, variant }: PostPhotoProps) {
  if (variant === "thumb") {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- owner-supplied URL on any host
      <img
        src={url}
        alt=""
        width={56}
        height={56}
        loading="lazy"
        className="size-14 shrink-0 rounded-xl border border-line object-cover"
      />
    );
  }
  return (
    <div className="aspect-[4/3] w-full overflow-hidden rounded-2xl border border-line bg-muted">
      {/* eslint-disable-next-line @next/next/no-img-element -- owner-supplied URL on any host */}
      <img
        src={url}
        alt="Photo on this post"
        loading="lazy"
        className="size-full object-cover"
      />
    </div>
  );
}
