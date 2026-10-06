/** YouTube / Vimeo links become an iframe; anything else plays as a file. */
function videoEmbed(url: string): { kind: 'iframe' | 'file'; src: string } | null {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return { kind: 'iframe', src: `https://www.youtube.com/embed/${yt[1]}` };
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return { kind: 'iframe', src: `https://player.vimeo.com/video/${vimeo[1]}` };
  if (/\.(mp4|webm|ogg|mov|m4v)(\?.*)?$/i.test(url)) return { kind: 'file', src: url };
  return { kind: 'iframe', src: url };
}

export default function LessonVideo({ url, path }: { url: string | null | undefined; path: string | null | undefined }) {
  const src = url ?? path;
  if (!src) return null;
  const embed = videoEmbed(src);
  if (!embed) return null;
  if (embed.kind === 'iframe') {
    return (
      <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
        <iframe
          src={embed.src}
          title="lesson video"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture"
          allowFullScreen
          className="w-full h-full"
        />
      </div>
    );
  }
  return <video src={embed.src} controls preload="metadata" className="w-full rounded-xl bg-black" />;
}
